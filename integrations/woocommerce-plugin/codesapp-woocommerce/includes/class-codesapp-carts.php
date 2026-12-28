<?php
/**
 * Unfinished checkouts: sent to CodesApp so the store can follow up, plus the
 * link that puts the same items back in the cart.
 *
 * @package CodesApp
 */

defined( 'ABSPATH' ) || exit;

class CodesApp_Carts {

	const OPTION   = 'codesapp_woo_carts';
	const META     = '_codesapp_cart';
	const ENDPOINT = 'codesapp_cart';

	public static function enabled() {
		return 'no' !== get_option( self::OPTION, 'yes' ) && null !== CodesApp_Connection::get();
	}

	public static function init() {
		// The link keeps working for carts already sent, even when capture is off.
		add_action( 'wp_loaded', array( __CLASS__, 'restore' ), 30 );
		add_action( 'admin_init', array( __CLASS__, 'privacy' ) );
		if ( ! self::enabled() ) {
			return;
		}
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'script' ) );
		add_action( 'wc_ajax_' . self::ENDPOINT, array( __CLASS__, 'capture' ) );
		// Classic checkout and the checkout block.
		add_action( 'woocommerce_checkout_create_order', array( __CLASS__, 'link_order' ) );
		add_action( 'woocommerce_store_api_checkout_update_order_meta', array( __CLASS__, 'link_order' ) );
		add_action( 'woocommerce_checkout_order_processed', array( __CLASS__, 'forget' ) );
		add_action( 'woocommerce_store_api_checkout_order_processed', array( __CLASS__, 'forget' ) );
	}

	public static function script() {
		if ( ! is_checkout() || is_order_received_page() || is_checkout_pay_page() ) {
			return;
		}
		wp_enqueue_script( 'codesapp-carts', plugins_url( 'assets/carts.js', CODESAPP_WOO_FILE ), array(), CODESAPP_WOO_VERSION, true );
		wp_localize_script(
			'codesapp-carts',
			'codesappCart',
			array(
				'url'   => WC_AJAX::get_endpoint( self::ENDPOINT ),
				'nonce' => wp_create_nonce( self::ENDPOINT ),
			)
		);
	}

	private static function token( $create = false ) {
		if ( ! WC()->session ) {
			return '';
		}
		$t = (string) WC()->session->get( 'codesapp_cart_token', '' );
		if ( '' === $t && $create ) {
			$t = bin2hex( random_bytes( 16 ) );
			WC()->session->set( 'codesapp_cart_token', $t );
		}
		return $t;
	}

	/** The checkout page reports what the shopper typed so far. */
	public static function capture() {
		check_ajax_referer( self::ENDPOINT, 'nonce' );
		$cart = WC()->cart;
		if ( ! $cart || $cart->is_empty() ) {
			wp_send_json_success();
		}
		$in = array();
		foreach ( array( 'first_name', 'last_name', 'address_1', 'address_2', 'city', 'state', 'postcode', 'country' ) as $f ) {
			$in[ $f ] = isset( $_POST[ $f ] ) ? substr( sanitize_text_field( wp_unslash( $_POST[ $f ] ) ), 0, 255 ) : '';
		}
		$in['phone'] = isset( $_POST['phone'] ) ? substr( preg_replace( '/[^0-9+]/', '', sanitize_text_field( wp_unslash( $_POST['phone'] ) ) ), 0, 20 ) : '';
		$in['email'] = isset( $_POST['email'] ) ? sanitize_email( wp_unslash( $_POST['email'] ) ) : '';
		if ( strlen( $in['phone'] ) < 9 && ! is_email( $in['email'] ) ) {
			wp_send_json_success(); // Nobody to contact yet.
		}

		$items = array();
		$link  = array();
		foreach ( $cart->get_cart() as $line ) {
			$product = $line['data'];
			$id      = ! empty( $line['variation_id'] ) ? (int) $line['variation_id'] : (int) $line['product_id'];
			$qty     = (int) $line['quantity'];
			if ( ! $product || $qty < 1 ) {
				continue;
			}
			$parent  = $product->is_type( 'variation' ) ? wc_get_product( $product->get_parent_id() ) : null;
			$items[] = array(
				'id'       => $id,
				'title'    => $parent ? $parent->get_name() : $product->get_name(),
				'variant'  => $parent ? implode( ' / ', array_filter( array_map( 'strval', $product->get_attributes() ) ) ) : '',
				'quantity' => $qty,
				'price'    => (string) round( ( (float) $line['line_total'] + (float) $line['line_tax'] ) / $qty, 2 ),
			);
			$link[]  = $id . 'x' . $qty;
		}
		if ( ! $items ) {
			wp_send_json_success();
		}

		$token = self::token( true );
		$body  = array(
			'token'        => $token,
			'items'        => $items,
			'customer'     => $in,
			'total'        => (string) $cart->get_total( 'edit' ),
			'currency'     => get_woocommerce_currency(),
			'recovery_url' => self::link( implode( '.', array_slice( $link, 0, 30 ) ) ),
		);
		$hash = md5( wp_json_encode( $body ) );
		if ( WC()->session->get( 'codesapp_cart_hash' ) !== $hash ) {
			$res = CodesApp_Connection::signed( 'codesapp.cart', $body, 8 );
			if ( ! is_wp_error( $res ) ) {
				WC()->session->set( 'codesapp_cart_hash', $hash );
			}
		}
		wp_send_json_success();
	}

	/** Remember which saved checkout this order came from. */
	public static function link_order( $order ) {
		$t = self::token();
		if ( '' !== $t && $order instanceof WC_Order ) {
			$order->update_meta_data( self::META, $t );
		}
	}

	/** Order placed: the shopper's next cart is a new one. */
	public static function forget() {
		if ( WC()->session ) {
			WC()->session->set( 'codesapp_cart_token', null );
			WC()->session->set( 'codesapp_cart_hash', null );
		}
	}

	private static function sign( $items ) {
		return substr( hash_hmac( 'sha256', 'cart|' . $items, wp_salt( 'auth' ) ), 0, 20 );
	}

	/** Only product numbers and quantities: no personal data in the link. */
	private static function link( $items ) {
		return add_query_arg(
			array(
				'codesapp_cart' => $items,
				'k'             => self::sign( $items ),
			),
			home_url( '/' )
		);
	}

	/** ?codesapp_cart=31x2.16x1 puts those items back and opens the checkout. */
	public static function restore() {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- signed link from a message.
		if ( empty( $_GET['codesapp_cart'] ) || is_admin() || ! WC()->cart ) {
			return;
		}
		$items = sanitize_text_field( wp_unslash( $_GET['codesapp_cart'] ) );
		$key   = isset( $_GET['k'] ) ? sanitize_text_field( wp_unslash( $_GET['k'] ) ) : '';
		// phpcs:enable
		nocache_headers(); // Page caches must never store this redirect.
		if ( ! hash_equals( self::sign( $items ), $key ) || ! preg_match( '/^\d+x\d+(\.\d+x\d+)*$/', $items ) ) {
			wp_safe_redirect( wc_get_page_permalink( 'shop' ) );
			exit;
		}
		WC()->cart->empty_cart();
		foreach ( explode( '.', $items ) as $pair ) {
			list( $id, $qty ) = array_map( 'intval', explode( 'x', $pair ) );
			$product          = wc_get_product( $id );
			if ( ! $product || $qty < 1 ) {
				continue;
			}
			if ( $product->is_type( 'variation' ) ) {
				WC()->cart->add_to_cart( $product->get_parent_id(), $qty, $id, $product->get_variation_attributes() );
			} else {
				WC()->cart->add_to_cart( $id, $qty );
			}
		}
		wp_safe_redirect( WC()->cart->is_empty() ? wc_get_page_permalink( 'shop' ) : wc_get_checkout_url() );
		exit;
	}

	/** Suggested text for the store's own privacy policy page. */
	public static function privacy() {
		if ( function_exists( 'wp_add_privacy_policy_content' ) ) {
			wp_add_privacy_policy_content(
				'CodesApp for WooCommerce',
				wp_kses_post( __( '<p>When you start a checkout, the name, phone number, email, address and cart you enter are saved even if you do not finish, so that we can help you complete your order by phone or WhatsApp. This is processed by CodesApp (https://apps.codentra.pk/privacy).</p>', 'codesapp-woocommerce' ) )
			);
		}
	}
}
