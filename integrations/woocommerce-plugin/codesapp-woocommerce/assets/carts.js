/* CodesApp: report an unfinished checkout once there is a phone number or email. */
( function () {
	var cfg = window.codesappCart;
	if ( ! cfg || ! window.FormData ) {
		return;
	}
	var fields = [ 'first_name', 'last_name', 'address_1', 'address_2', 'city', 'state', 'postcode', 'country', 'phone' ];
	var timer = null;
	var last = '';

	// Block checkout uses "shipping-phone", the classic one "billing_phone".
	function value( name ) {
		var ids = [ 'shipping-' + name, 'billing-' + name, 'billing_' + name, 'shipping_' + name ];
		for ( var i = 0; i < ids.length; i++ ) {
			var el = document.getElementById( ids[ i ] );
			var v = el && typeof el.value === 'string' ? el.value.trim() : '';
			if ( v ) {
				return v;
			}
		}
		return '';
	}

	function collect() {
		var d = {};
		fields.forEach( function ( f ) {
			d[ f ] = value( f );
		} );
		var mail = document.getElementById( 'email' ) || document.getElementById( 'billing_email' );
		d.email = mail ? mail.value.trim() : '';
		return d;
	}

	function send() {
		timer = null;
		var d = collect();
		var ready = d.phone.replace( /\D/g, '' ).length >= 9 || /^\S+@\S+\.\S{2,}$/.test( d.email );
		var key = JSON.stringify( d );
		if ( ! ready || key === last ) {
			return;
		}
		last = key;
		var body = new FormData();
		Object.keys( d ).forEach( function ( k ) {
			body.append( k, d[ k ] );
		} );
		body.append( 'nonce', cfg.nonce );
		fetch( cfg.url, { method: 'POST', body: body, credentials: 'same-origin', keepalive: true } ).catch( function () {} );
	}

	function soon( ms ) {
		clearTimeout( timer );
		timer = setTimeout( send, ms );
	}

	document.addEventListener( 'input', function () { soon( 2500 ); }, true );
	document.addEventListener( 'change', function () { soon( 1000 ); }, true );
	document.addEventListener( 'visibilitychange', function () {
		if ( document.visibilityState === 'hidden' && timer ) {
			clearTimeout( timer );
			send();
		}
	} );
	soon( 4000 ); // Returning customers: the form is already filled in.
} )();
