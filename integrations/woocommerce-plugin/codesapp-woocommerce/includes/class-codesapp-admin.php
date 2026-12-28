<?php
/**
 * WooCommerce > CodesApp page.
 *
 * @package CodesApp
 */

defined( 'ABSPATH' ) || exit;

class CodesApp_Admin {

	const PAGE = 'codesapp';
	const CAP  = 'manage_woocommerce';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ), 60 );
		add_action( 'admin_post_codesapp_action', array( __CLASS__, 'action' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( CODESAPP_WOO_FILE ), array( __CLASS__, 'links' ) );
	}

	public static function url( $args = array() ) {
		return add_query_arg( array_merge( array( 'page' => self::PAGE ), $args ), admin_url( 'admin.php' ) );
	}

	public static function links( $links ) {
		array_unshift( $links, '<a href="' . esc_url( self::url() ) . '">' . esc_html__( 'Connection', 'codesapp-woocommerce' ) . '</a>' );
		return $links;
	}

	public static function menu() {
		$hook = add_submenu_page( 'woocommerce', 'CodesApp', 'CodesApp', self::CAP, self::PAGE, array( __CLASS__, 'render' ) );
		if ( $hook ) {
			add_action( 'load-' . $hook, array( __CLASS__, 'on_load' ) );
		}
	}

	private static function notice_key() {
		return 'codesapp_woo_notice_' . get_current_user_id();
	}

	private static function done( $type, $message ) {
		set_transient( self::notice_key(), array( $type, $message ), 5 * MINUTE_IN_SECONDS );
		wp_safe_redirect( self::url() );
		exit;
	}

	/** Coming back from CodesApp. Protected by the one-time state, not a nonce. */
	public static function on_load() {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended
		if ( ! current_user_can( self::CAP ) || empty( $_GET['ca_state'] ) ) {
			return;
		}
		if ( empty( $_GET['ca_code'] ) ) {
			self::done( 'warning', __( 'The connection was cancelled.', 'codesapp-woocommerce' ) );
		}
		$res = CodesApp_Connection::finish(
			sanitize_text_field( wp_unslash( $_GET['ca_code'] ) ),
			sanitize_text_field( wp_unslash( $_GET['ca_state'] ) )
		);
		// phpcs:enable
		if ( is_wp_error( $res ) ) {
			self::done( 'error', $res->get_error_message() );
		}
		self::done( 'success', __( 'Connected. Orders from the last 30 days are being copied to CodesApp now.', 'codesapp-woocommerce' ) );
	}

	public static function action() {
		check_admin_referer( 'codesapp_action' );
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'You are not allowed to do this.', 'codesapp-woocommerce' ) );
		}
		$do = isset( $_POST['do'] ) ? sanitize_key( $_POST['do'] ) : '';
		if ( 'connect' === $do ) {
			$blocker = CodesApp_Connection::blocker();
			if ( $blocker ) {
				self::done( 'error', $blocker );
			}
			wp_redirect( CodesApp_Connection::begin() ); // phpcs:ignore WordPress.Security.SafeRedirect -- fixed CodesApp address.
			exit;
		}
		if ( 'repair' === $do ) {
			CodesApp_Connection::install_webhooks();
			self::done( 'success', __( 'Order updates are switched on again.', 'codesapp-woocommerce' ) );
		}
		if ( 'carts_on' === $do || 'carts_off' === $do ) {
			update_option( CodesApp_Carts::OPTION, 'carts_on' === $do ? 'yes' : 'no' );
			self::done( 'success', 'carts_on' === $do ? __( 'Unfinished checkouts are sent to CodesApp.', 'codesapp-woocommerce' ) : __( 'Unfinished checkouts are no longer sent.', 'codesapp-woocommerce' ) );
		}
		if ( 'disconnect' === $do ) {
			CodesApp_Connection::disconnect();
			self::done( 'success', __( 'Disconnected. New orders no longer go to CodesApp.', 'codesapp-woocommerce' ) );
		}
		wp_safe_redirect( self::url() );
		exit;
	}

	private static function button( $do, $label, $class = 'button', $confirm = '' ) {
		printf(
			'<form method="post" action="%s" style="display:inline-block;margin:0 8px 0 0"%s><input type="hidden" name="action" value="codesapp_action"><input type="hidden" name="do" value="%s">%s<button type="submit" class="%s">%s</button></form>',
			esc_url( admin_url( 'admin-post.php' ) ),
			$confirm ? ' onsubmit="return confirm(\'' . esc_js( $confirm ) . '\')"' : '',
			esc_attr( $do ),
			wp_nonce_field( 'codesapp_action', '_wpnonce', true, false ), // phpcs:ignore WordPress.Security.EscapeOutput
			esc_attr( $class ),
			esc_html( $label )
		);
	}

	private static function row( $label, $ok, $text ) {
		printf(
			'<tr><th scope="row">%s</th><td><span class="dashicons %s" style="color:%s" aria-hidden="true"></span> %s</td></tr>',
			esc_html( $label ),
			$ok ? 'dashicons-yes-alt' : 'dashicons-warning',
			$ok ? '#0a7d4b' : '#b32d2e',
			esc_html( $text )
		);
	}

	public static function render() {
		$notice = get_transient( self::notice_key() );
		if ( is_array( $notice ) ) {
			delete_transient( self::notice_key() );
		}
		echo '<div class="wrap"><h1>CodesApp</h1>';
		if ( is_array( $notice ) ) {
			printf( '<div class="notice notice-%s"><p>%s</p></div>', esc_attr( $notice[0] ), esc_html( $notice[1] ) );
		}
		$c = CodesApp_Connection::get();
		echo '<div class="card" style="max-width:720px">';
		if ( ! $c ) {
			echo '<h2>' . esc_html__( 'Connect this store', 'codesapp-woocommerce' ) . '</h2>';
			echo '<p>' . esc_html__( 'CodesApp opens, you sign in and approve, and you come back here. There is nothing to copy.', 'codesapp-woocommerce' ) . '</p>';
			echo '<p>' . esc_html__( 'CodesApp will be able to read and change your products, stock, orders and customers. Orders from the last 30 days are copied when you connect. Unfinished checkouts are sent too; you can turn that off here.', 'codesapp-woocommerce' ) . '</p>';
			$blocker = CodesApp_Connection::blocker();
			if ( $blocker ) {
				echo '<div class="notice notice-error inline"><p>' . esc_html( $blocker ) . '</p></div>';
			} else {
				echo '<p>';
				self::button( 'connect', __( 'Connect to CodesApp', 'codesapp-woocommerce' ), 'button button-primary button-hero' );
				echo '</p>';
			}
		} else {
			self::render_status( $c );
		}
		echo '</div></div>';
	}

	private static function render_status( $c ) {
		$s        = CodesApp_Connection::status();
		$reach    = ! is_wp_error( $s ) && ! empty( $s['ok'] );
		$hooks_ok = CodesApp_Connection::webhooks_ok();
		$active   = $reach && ( empty( $s['status'] ) || 'active' === $s['status'] );

		echo '<h2>' . esc_html__( 'Connection', 'codesapp-woocommerce' ) . '</h2><table class="form-table" role="presentation">';
		self::row( __( 'Workspace', 'codesapp-woocommerce' ), $active, $c['workspace'] );
		if ( is_wp_error( $s ) ) {
			$text = $s->get_error_message();
		} elseif ( ! $reach ) {
			$text = __( 'CodesApp no longer accepts this connection. Connect again to fix it.', 'codesapp-woocommerce' );
		} else {
			$text = $active ? __( 'Working', 'codesapp-woocommerce' ) : __( 'This store is switched off in CodesApp.', 'codesapp-woocommerce' );
		}
		self::row( __( 'CodesApp', 'codesapp-woocommerce' ), $active, $text );
		self::row(
			__( 'Order updates', 'codesapp-woocommerce' ),
			$hooks_ok,
			$hooks_ok ? __( 'On', 'codesapp-woocommerce' ) : __( 'Off. Click "Turn order updates on".', 'codesapp-woocommerce' )
		);
		$carts = CodesApp_Carts::enabled();
		printf(
			'<tr><th scope="row">%s</th><td><p style="margin:0 0 8px">%s</p>',
			esc_html__( 'Unfinished checkouts', 'codesapp-woocommerce' ),
			esc_html(
				$carts
					? __( 'On. When a shopper types a phone number or email at checkout but does not order, the cart appears in CodesApp under Orders, Abandoned.', 'codesapp-woocommerce' )
					: __( 'Off.', 'codesapp-woocommerce' )
			)
		);
		self::button( $carts ? 'carts_off' : 'carts_on', $carts ? __( 'Turn off', 'codesapp-woocommerce' ) : __( 'Turn on', 'codesapp-woocommerce' ) );
		echo '</td></tr>';
		if ( $reach ) {
			$last = ! empty( $s['lastOrderAt'] ) ? strtotime( $s['lastOrderAt'] ) : 0;
			printf(
				'<tr><th scope="row">%s</th><td>%s</td></tr>',
				esc_html__( 'Last order received', 'codesapp-woocommerce' ),
				esc_html(
					$last
						/* translators: %s: time difference, e.g. "5 mins" */
						? sprintf( __( '%s ago', 'codesapp-woocommerce' ), human_time_diff( $last, time() ) )
						: __( 'None yet. New orders arrive within a few seconds.', 'codesapp-woocommerce' )
				)
			);
		}
		if ( isset( $c['api_ok'] ) && ! $c['api_ok'] ) {
			self::row( __( 'Store access', 'codesapp-woocommerce' ), false, __( 'CodesApp could not read your store when it connected. A security plugin or firewall may be blocking it. Allow the WooCommerce REST API, then connect again.', 'codesapp-woocommerce' ) );
		}
		echo '</table><p>';
		echo '<a class="button button-primary" style="margin-right:8px" target="_blank" rel="noopener" href="' . esc_url( CODESAPP_WOO_APP . '/orders/fulfillment' ) . '">' . esc_html__( 'Open CodesApp', 'codesapp-woocommerce' ) . '</a>';
		if ( ! $hooks_ok ) {
			self::button( 'repair', __( 'Turn order updates on', 'codesapp-woocommerce' ) );
		}
		self::button( 'connect', __( 'Connect again', 'codesapp-woocommerce' ) );
		self::button( 'disconnect', __( 'Disconnect', 'codesapp-woocommerce' ), 'button button-link-delete', __( 'Stop sending orders to CodesApp?', 'codesapp-woocommerce' ) );
		echo '</p>';
	}
}
