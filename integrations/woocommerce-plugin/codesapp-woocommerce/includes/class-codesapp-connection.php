<?php
/**
 * The link between this store and one CodesApp workspace.
 *
 * @package CodesApp
 */

defined( 'ABSPATH' ) || exit;

class CodesApp_Connection {

	const OPTION = 'codesapp_woo_connection';

	/** @return array|null */
	public static function get() {
		$c = get_option( self::OPTION );
		return is_array( $c ) && ! empty( $c['webhook_url'] ) && ! empty( $c['secret'] ) ? $c : null;
	}

	/** Why this site can't connect yet, or '' when it can. */
	public static function blocker() {
		if ( ! wp_is_using_https() ) {
			return __( 'Your site must use https before it can connect.', 'codesapp-woocommerce' );
		}
		if ( ! get_option( 'permalink_structure' ) ) {
			return __( 'Go to Settings > Permalinks, choose "Post name" and save. CodesApp needs it to read your store.', 'codesapp-woocommerce' );
		}
		return '';
	}

	private static function pending_key() {
		return 'codesapp_woo_pending_' . get_current_user_id();
	}

	/** Start: remember a one-time request, return the CodesApp page to open. */
	public static function begin() {
		$state    = bin2hex( random_bytes( 16 ) );
		$verifier = bin2hex( random_bytes( 32 ) );
		set_transient(
			self::pending_key(),
			array(
				'state'    => $state,
				'verifier' => $verifier,
			),
			15 * MINUTE_IN_SECONDS
		);
		return CODESAPP_WOO_APP . '/connect/woocommerce?' . http_build_query(
			array(
				'site'      => home_url(),
				'name'      => wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ),
				'return'    => CodesApp_Admin::url(),
				'state'     => $state,
				'challenge' => hash( 'sha256', $verifier ),
			)
		);
	}

	/**
	 * Finish: swap the one-time code for the connection.
	 *
	 * @return true|WP_Error
	 */
	public static function finish( $code, $state ) {
		$pending = get_transient( self::pending_key() );
		delete_transient( self::pending_key() );
		if ( ! is_array( $pending ) || ! hash_equals( $pending['state'], $state ) ) {
			return new WP_Error( 'codesapp_state', __( 'This connection request has expired. Please click Connect again.', 'codesapp-woocommerce' ) );
		}

		$old = self::get();
		$key = self::create_api_key();
		if ( is_wp_error( $key ) ) {
			return $key;
		}

		$res = self::post(
			CODESAPP_WOO_APP . '/api/public/woo-plugin/exchange',
			array(
				'code'           => $code,
				'verifier'       => $pending['verifier'],
				'site'           => home_url(),
				'consumerKey'    => $key['consumer_key'],
				'consumerSecret' => $key['consumer_secret'],
				'pluginVersion'  => CODESAPP_WOO_VERSION,
			)
		);
		if ( is_wp_error( $res ) ) {
			self::delete_api_key( $key['key_id'] );
			return $res;
		}
		if ( empty( $res['webhookUrl'] ) || empty( $res['webhookSecret'] ) || 0 !== strpos( $res['webhookUrl'], CODESAPP_WOO_APP . '/' ) ) {
			self::delete_api_key( $key['key_id'] );
			return new WP_Error( 'codesapp_reply', __( 'CodesApp sent an unexpected answer. Please try again.', 'codesapp-woocommerce' ) );
		}

		if ( $old && ! empty( $old['key_id'] ) ) {
			self::delete_api_key( (int) $old['key_id'] );
		}
		update_option(
			self::OPTION,
			array(
				'webhook_url'  => $res['webhookUrl'],
				'secret'       => $res['webhookSecret'],
				'workspace'    => isset( $res['workspace'] ) ? sanitize_text_field( $res['workspace'] ) : '',
				'key_id'       => $key['key_id'],
				'user_id'      => get_current_user_id(),
				'connected_at' => time(),
				'api_ok'       => ! empty( $res['apiReachable'] ),
			),
			false
		);
		self::install_webhooks();
		return true;
	}

	/** (Re)create both order webhooks; replaces any older CodesApp ones. */
	public static function install_webhooks() {
		$c = self::get();
		if ( ! $c ) {
			return;
		}
		self::delete_webhooks();
		$topics = array(
			'order.created' => 'CodesApp: order created',
			'order.updated' => 'CodesApp: order updated',
		);
		foreach ( $topics as $topic => $name ) {
			$w = new WC_Webhook();
			$w->set_name( $name );
			$w->set_user_id( (int) $c['user_id'] );
			$w->set_topic( $topic );
			$w->set_secret( $c['secret'] );
			$w->set_delivery_url( $c['webhook_url'] );
			$w->set_api_version( 'wp_api_v3' );
			$w->set_status( 'active' );
			$w->save();
		}
	}

	/** @return WC_Webhook[] every webhook of this store that points at CodesApp */
	public static function webhooks() {
		$out = array();
		foreach ( WC_Data_Store::load( 'webhook' )->search_webhooks( array( 'limit' => -1 ) ) as $id ) {
			$w = wc_get_webhook( $id );
			if ( $w && 0 === strpos( $w->get_delivery_url(), CODESAPP_WOO_APP . '/webhooks/woocommerce/' ) ) {
				$out[] = $w;
			}
		}
		return $out;
	}

	public static function delete_webhooks() {
		foreach ( self::webhooks() as $w ) {
			$w->delete( true );
		}
	}

	/** Both webhooks present and switched on? WooCommerce turns one off after repeated failures. */
	public static function webhooks_ok() {
		$on = array();
		foreach ( self::webhooks() as $w ) {
			if ( 'active' === $w->get_status() ) {
				$on[ $w->get_topic() ] = true;
			}
		}
		return isset( $on['order.created'], $on['order.updated'] );
	}

	/** Ask CodesApp how the connection looks from its side. */
	public static function status() {
		return self::signed( 'codesapp.status' );
	}

	public static function disconnect() {
		if ( self::get() ) {
			self::signed( 'codesapp.disconnect' ); // Best effort: this side is always cleaned up.
		}
		self::remove_local();
	}

	public static function remove_local() {
		$c = get_option( self::OPTION );
		if ( class_exists( 'WC_Webhook' ) ) {
			self::delete_webhooks();
		}
		if ( is_array( $c ) && ! empty( $c['key_id'] ) ) {
			self::delete_api_key( (int) $c['key_id'] );
		}
		delete_option( self::OPTION );
		delete_option( 'codesapp_woo_carts' );
	}

	private static function create_api_key() {
		global $wpdb;
		$ck = 'ck_' . wc_rand_hash();
		$cs = 'cs_' . wc_rand_hash();
		$ok = $wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			$wpdb->prefix . 'woocommerce_api_keys',
			array(
				'user_id'         => get_current_user_id(),
				'description'     => 'CodesApp',
				'permissions'     => 'read_write',
				'consumer_key'    => wc_api_hash( $ck ),
				'consumer_secret' => $cs,
				'truncated_key'   => substr( $ck, -7 ),
			),
			array( '%d', '%s', '%s', '%s', '%s', '%s' )
		);
		if ( ! $ok ) {
			return new WP_Error( 'codesapp_key', __( 'Could not create the WooCommerce API key.', 'codesapp-woocommerce' ) );
		}
		return array(
			'key_id'          => (int) $wpdb->insert_id,
			'consumer_key'    => $ck,
			'consumer_secret' => $cs,
		);
	}

	private static function delete_api_key( $key_id ) {
		global $wpdb;
		$wpdb->delete( $wpdb->prefix . 'woocommerce_api_keys', array( 'key_id' => $key_id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	}

	/** POST signed the same way WooCommerce signs its webhooks. */
	public static function signed( $topic, $data = array(), $timeout = 30 ) {
		$c    = self::get();
		$body = wp_json_encode(
			array_merge(
				$data,
				array(
					'ts'            => time(),
					'pluginVersion' => CODESAPP_WOO_VERSION,
				)
			)
		);
		return self::post(
			$c['webhook_url'],
			$body,
			array(
				'X-WC-Webhook-Topic'     => $topic,
				'X-WC-Webhook-Signature' => base64_encode( hash_hmac( 'sha256', $body, $c['secret'], true ) ), // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions
			),
			$timeout
		);
	}

	/** @return array|WP_Error the `data` part of CodesApp's answer */
	private static function post( $url, $body, $headers = array(), $timeout = 30 ) {
		$res = wp_remote_post(
			$url,
			array(
				'timeout'     => $timeout,
				'redirection' => 0,
				'headers'     => array_merge( array( 'Content-Type' => 'application/json' ), $headers ),
				'body'        => is_string( $body ) ? $body : wp_json_encode( $body ),
			)
		);
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'codesapp_http', __( 'Could not reach CodesApp from this server:', 'codesapp-woocommerce' ) . ' ' . $res->get_error_message() );
		}
		$code = wp_remote_retrieve_response_code( $res );
		$json = json_decode( wp_remote_retrieve_body( $res ), true );
		if ( $code < 200 || $code >= 300 || ! is_array( $json ) ) {
			$msg = is_array( $json ) && ! empty( $json['message'] ) && is_string( $json['message'] )
				? sanitize_text_field( $json['message'] )
				/* translators: %d: HTTP status code */
				: sprintf( __( 'CodesApp answered with an error (%d).', 'codesapp-woocommerce' ), $code );
			return new WP_Error( 'codesapp_error', $msg );
		}
		return isset( $json['data'] ) && is_array( $json['data'] ) ? $json['data'] : array();
	}
}
