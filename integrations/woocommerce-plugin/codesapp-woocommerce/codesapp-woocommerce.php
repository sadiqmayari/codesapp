<?php
/**
 * Plugin Name: CodesApp for WooCommerce
 * Plugin URI: https://apps.codentra.pk/
 * Description: Connects your WooCommerce store to CodesApp: orders, stock, products and unfinished checkouts, with nothing to copy and paste.
 * Version: 1.1.0
 * Author: Codentra
 * Author URI: https://codentra.pk/
 * License: GPLv2 or later
 * Text Domain: codesapp-woocommerce
 * Requires at least: 6.2
 * Requires PHP: 7.4
 * Requires Plugins: woocommerce
 * WC requires at least: 8.0
 * WC tested up to: 11.4
 * Update URI: https://apps.codentra.pk/codesapp-woocommerce
 */

defined( 'ABSPATH' ) || exit;

define( 'CODESAPP_WOO_VERSION', '1.1.0' );
define( 'CODESAPP_WOO_FILE', __FILE__ );
define( 'CODESAPP_WOO_APP', 'https://apps.codentra.pk' );

require_once __DIR__ . '/includes/class-codesapp-connection.php';
require_once __DIR__ . '/includes/class-codesapp-admin.php';
require_once __DIR__ . '/includes/class-codesapp-delivery.php';
require_once __DIR__ . '/includes/class-codesapp-carts.php';
require_once __DIR__ . '/includes/class-codesapp-updater.php';

// Works with WooCommerce's high-performance order tables.
add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', CODESAPP_WOO_FILE, true );
		}
	}
);

add_action(
	'plugins_loaded',
	static function () {
		CodesApp_Updater::init();
		if ( class_exists( 'WooCommerce' ) ) {
			CodesApp_Admin::init();
			CodesApp_Delivery::init();
			CodesApp_Carts::init();
		}
	}
);
