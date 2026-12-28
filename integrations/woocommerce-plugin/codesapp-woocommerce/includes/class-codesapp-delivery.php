<?php
/**
 * Sends CodesApp's order webhooks right away.
 *
 * WooCommerce queues webhooks and only works through the queue when somebody
 * visits the site, so on a quiet store an order can wait a long time. When one of
 * our webhooks is queued, this pokes the site itself in the background (the
 * shopper never waits) and that request sends just our queued webhooks.
 *
 * @package CodesApp
 */

defined( 'ABSPATH' ) || exit;

class CodesApp_Delivery {

	const ACTION = 'codesapp_send_now';
	const HOOK   = 'woocommerce_deliver_webhook_async';

	/** @var bool one of our webhooks was queued in this request */
	private static $queued = false;

	public static function init() {
		add_filter( 'woocommerce_webhook_deliver_async', array( __CLASS__, 'noticed' ), 10, 2 );
		add_action( 'shutdown', array( __CLASS__, 'poke' ), 100 ); // After WooCommerce fills its queue (10).
		add_action( 'wp_ajax_' . self::ACTION, array( __CLASS__, 'send' ) );
		add_action( 'wp_ajax_nopriv_' . self::ACTION, array( __CLASS__, 'send' ) );
	}

	public static function noticed( $async, $webhook ) {
		$c = CodesApp_Connection::get();
		if ( $async && $c && $webhook->get_delivery_url() === $c['webhook_url'] ) {
			self::$queued = true;
		}
		return $async;
	}

	private static function token( $window ) {
		$c = CodesApp_Connection::get();
		return $c ? hash_hmac( 'sha256', self::ACTION . '|' . $window, $c['secret'] ) : '';
	}

	private static function window() {
		return (int) floor( time() / 300 );
	}

	public static function poke() {
		if ( ! self::$queued ) {
			return;
		}
		self::$queued = false;
		wp_remote_post(
			admin_url( 'admin-ajax.php' ),
			array(
				'blocking'  => false,
				'timeout'   => 1,
				'sslverify' => apply_filters( 'https_local_ssl_verify', false ), // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals -- WordPress' own filter for calls to itself.
				'body'      => array(
					'action' => self::ACTION,
					'token'  => self::token( self::window() ),
				),
			)
		);
	}

	/** The background request. Proven by a short-lived token, not by a login. */
	public static function send() {
		$token = isset( $_POST['token'] ) ? sanitize_text_field( wp_unslash( $_POST['token'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Missing
		$now   = self::window();
		$ok    = '' !== $token && ( hash_equals( self::token( $now ), $token ) || hash_equals( self::token( $now - 1 ), $token ) );
		if ( ! $ok || ! function_exists( 'as_get_scheduled_actions' ) || ! class_exists( 'ActionScheduler' ) ) {
			wp_die( '', '', array( 'response' => 403 ) );
		}
		ignore_user_abort( true );
		$mine = array();
		foreach ( CodesApp_Connection::webhooks() as $w ) {
			$mine[ $w->get_id() ] = true;
		}
		$pending = as_get_scheduled_actions(
			array(
				'hook'     => self::HOOK,
				'status'   => ActionScheduler_Store::STATUS_PENDING,
				'per_page' => 20,
				'order'    => 'ASC',
			)
		);
		foreach ( $pending as $id => $action ) {
			$args = $action->get_args();
			if ( isset( $args['webhook_id'], $mine[ (int) $args['webhook_id'] ] ) ) {
				ActionScheduler::runner()->process_action( $id, 'CodesApp' );
			}
		}
		wp_die( '', '', array( 'response' => 200 ) );
	}
}
