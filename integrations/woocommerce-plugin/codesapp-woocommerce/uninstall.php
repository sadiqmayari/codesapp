<?php
/**
 * Deleting the plugin removes the order webhooks, the API key and the saved connection.
 *
 * @package CodesApp
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

define( 'CODESAPP_WOO_APP', 'https://apps.codentra.pk' );
define( 'CODESAPP_WOO_VERSION', 'uninstall' );
require_once __DIR__ . '/includes/class-codesapp-connection.php';

CodesApp_Connection::remove_local();
