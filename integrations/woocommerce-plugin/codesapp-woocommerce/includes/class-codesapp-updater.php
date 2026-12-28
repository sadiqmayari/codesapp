<?php
/**
 * Updates come from CodesApp, shown as normal WordPress plugin updates.
 *
 * @package CodesApp
 */

defined( 'ABSPATH' ) || exit;

class CodesApp_Updater {

	const SLUG = 'codesapp-woocommerce';

	public static function init() {
		// WordPress asks this filter because of the plugin's "Update URI" header.
		add_filter( 'update_plugins_apps.codentra.pk', array( __CLASS__, 'check' ), 10, 3 );
		add_filter( 'plugins_api', array( __CLASS__, 'details' ), 10, 3 );
	}

	private static function info() {
		$res  = wp_remote_get( CODESAPP_WOO_APP . '/downloads/codesapp-woocommerce.json', array( 'timeout' => 10 ) );
		$json = is_wp_error( $res ) || 200 !== wp_remote_retrieve_response_code( $res ) ? null : json_decode( wp_remote_retrieve_body( $res ), true );
		return is_array( $json ) && ! empty( $json['version'] ) && ! empty( $json['package'] ) && 0 === strpos( $json['package'], CODESAPP_WOO_APP . '/downloads/' ) ? $json : null;
	}

	public static function check( $update, $plugin_data, $plugin_file ) {
		if ( plugin_basename( CODESAPP_WOO_FILE ) !== $plugin_file ) {
			return $update;
		}
		$i = self::info();
		return $i ? array(
			'slug'         => self::SLUG,
			'version'      => $i['version'],
			'url'          => CODESAPP_WOO_APP,
			'package'      => $i['package'],
			'tested'       => $i['tested'],
			'requires_php' => $i['requires_php'],
		) : $update;
	}

	public static function details( $result, $action, $args ) {
		if ( 'plugin_information' !== $action || empty( $args->slug ) || self::SLUG !== $args->slug ) {
			return $result;
		}
		$i = self::info();
		if ( ! $i ) {
			return $result;
		}
		return (object) array(
			'name'          => 'CodesApp for WooCommerce',
			'slug'          => self::SLUG,
			'version'       => $i['version'],
			'author'        => 'Codentra',
			'homepage'      => CODESAPP_WOO_APP,
			'requires'      => $i['requires'],
			'tested'        => $i['tested'],
			'requires_php'  => $i['requires_php'],
			'download_link' => $i['package'],
			'sections'      => array( 'changelog' => wp_kses_post( $i['changelog'] ) ),
		);
	}
}
