// "Edit order" form: order 61690 (unbooked, two bundles + one product).
const v = (n) => `gid://shopify/ProductVariant/${n}`;
const L = (n) => `gid://shopify/LineItem/${n}`;
const ash = { variantId: v(11), title: 'Rose Hand Cream', qty: 1, price: 3199, net: 2332.91 };
const mvm = { variantId: v(12), title: 'Oat Body Wash', qty: 1, price: 1599, net: 1166.09 };
const img = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="${c}22"/><rect x="15" y="10" width="18" height="30" rx="4" fill="${c}"/></svg>`)}`;
const item = (id, variantId, title, quantity, price, c, o = {}) => ({ lineItemId: L(id), variantId, title, variantTitle: null, quantity, price: String(price), discountAmount: 0, lockedDiscount: 0, image: img(c), ...o });
export default (u) => {
  const p = u.pathname.replace(/^\/api/, '');
  if (p === '/shopify/orders/detail' && /61690/.test(u.search)) {
    return { order: { orderGid: 'gid://shopify/Order/61690', orderName: '#61690', orderNumber: '61690', numericId: '61690', adminUrl: null, storeId: 1, storeLabel: 'Meher Lane', storeIsPrimary: true, customerName: 'Ayesha Khan', phone: '03005550142', email: null, city: 'Karachi', address1: 'House 12, Street 4', address2: null, countryCode: 'PK', totalPrice: 14795, totalOutstanding: 14795, subtotalPrice: 14795, totalDiscounts: 0, totalShipping: 0, totalTax: 0, currency: 'PKR', financialStatus: 'pending', paymentGateway: 'cod', fulfillmentStatus: 'unfulfilled', createdAt: new Date().toISOString(), internalNote: 'Call before delivery.' }, lineItems: [{ title: 'Spa Set', quantity: 2, price: '3499' }], lineItemsSummary: '', callLogs: [], teamActions: [], createdByAgent: null, assignedAgent: null, shipment: null, confirmation: null, conversationId: null, sameNumberInOtherStores: 0 };
  }
  if (p === '/shopify/orders/editable') {
    return { fulfillmentStatus: 'unfulfilled', editable: true, blockedReason: null, currency: 'PKR', storeId: 1, currentTotal: 14795, currentCollect: 14795, shipping: null, shippingAddress: { address1: 'House 12', city: 'Karachi', countryCode: 'PK' },
      items: [item(1, v(11), ash.title, 2, 2332.91, '#a8438f'), item(2, v(12), mvm.title, 2, 1166.09, '#26875a'), item(3, v(11), ash.title, 2, 2399.5, '#3a4fb5'), item(4, v(14), 'Lavender Pillow Mist', 2, 1499, '#1f9fc4')],
      bundles: [
        { key: 'g1', variantId: v(21), title: 'Spa Evening Set', price: 3499, parts: [{ ...ash, lines: [{ lineItemId: L(1), quantity: 2, unitPrice: 2332.91 }] }, { ...mvm, lines: [{ lineItemId: L(2), quantity: 2, unitPrice: 1166.09 }] }] },
        { key: 'g2', variantId: v(22), title: 'Hand Cream Duo', price: 4799, parts: [{ ...ash, qty: 2, net: 2399.5, lines: [{ lineItemId: L(3), quantity: 2, unitPrice: 2399.5 }] }] },
      ] };
  }
  if (p === '/shopify/orders/edit-preview') return { subtotal: null, total: null, outstanding: null, collect: null, currency: 'PKR', warnings: [], issues: [] };
  if (p === '/shopify/products' && u.searchParams.get('all')) return [
    { variantId: v(23), productTitle: 'Kids Bath Duo', variantTitle: '', price: '4649', image: img('#f08a24'), available: true, isBundle: true },
    { variantId: v(15), productTitle: 'Glow Face Serum', variantTitle: '', price: '3299', image: img('#d8457c'), available: true, isBundle: false },
  ];
  if (p === '/shopify/bundle-parts') return { [v(23)]: { title: 'Kids Bath Duo', price: 4649, parts: [{ variantId: v(13), title: 'Kids Bubble Bath', qty: 2, price: 2499, net: 2324.5 }] } };
  if (p === '/inventory/availability') return { allowBackorder: false, items: [{ variantId: v(15), tracked: true, available: 3, sellable: true }] };
  return undefined;
};
