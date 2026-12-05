// Shared (non-client) content for the track.codentra.pk landing: rendered by
// TrackLanding and emitted as FAQPage JSON-LD by app/track/page.tsx.

export const STATUS_GUIDE: { status: string; text: string }[] = [
  { status: 'Booked', text: 'The store has handed your order to a courier and a tracking number was created. The parcel may still be at the store, waiting for pickup.' },
  { status: 'Picked up', text: 'The courier has collected the parcel from the store and taken it to their nearest branch.' },
  { status: 'In transit', text: 'The parcel is moving between courier branches, usually from the store’s city to yours. Inter-city parcels in Pakistan normally take 2–5 working days.' },
  { status: 'Out for delivery', text: 'A rider has your parcel and will try to deliver it today. Keep your phone on — most riders call before arriving.' },
  { status: 'Delivery attempted', text: 'The rider could not deliver (no answer, address not found, or nobody to receive it). The courier usually tries again; you can also call the courier or the store to arrange a time.' },
  { status: 'Delivered', text: 'The parcel was handed over. If you did not receive it, contact the store straight away with your tracking number.' },
  { status: 'Returning to store', text: 'Delivery did not succeed and the parcel is on its way back to the store. Contact the store if you still want the order.' },
];

export const TRACK_FAQ: { q: string; a: string }[] = [
  { q: 'My tracking number shows no updates. What should I do?', a: 'Couriers usually add the first scan within 24 hours of pickup. If the parcel is still “Booked” after two working days, ask the store whether it has been handed over.' },
  { q: 'How long does delivery take?', a: 'Within the same city most parcels arrive in 1–2 working days. Between cities it is usually 2–5 working days, and longer for remote areas or during sales and holidays.' },
  { q: 'Can I pay cash on delivery?', a: 'If you chose cash on delivery when ordering, keep the exact amount ready. The amount to pay is in the order message the store sent you, not on this page.' },
  { q: 'The rider could not reach me. Will they come again?', a: 'Most couriers make one or two more attempts. Make sure your phone is on and your address has a landmark. You can also call the courier with your tracking number to set a time.' },
  { q: 'Why can’t I see my items or address here?', a: 'To keep your details private, this page shows only the delivery status. The full order is in the tracking link the store sent you on WhatsApp.' },
];
