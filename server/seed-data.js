/* Starting data, inserted only when the database is empty. */
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
const now = () => stamp(new Date());
const soon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

function L(id, title, area, type, price, beds, specs, landmark, amen, owner, rating, rev, verified, hue) {
    return { id: id, title: title, area: area, type: type, price: price, beds: beds, specs: specs, landmark: landmark,
      rules: 'Independent gate key • Quiet after 10:30 PM', amenities: amen, ownerId: owner, rating: rating, reviews: rev,
      verified: verified, hue: hue, createdAt: now() };
  }

const users = [
      { id: 'u_admin', name: 'Anamol Pyakurel', username: 'admin', email: 'anamol@aavas.com', phone: '9801000001', password: 'admin-password', role: 'admin', joined: now() },
      { id: 'u_ll1', name: 'Landlord 1', username: 'landlord1', email: 'landlord1@aavas.com', phone: '9841223344', password: 'landlord1-password', role: 'landlord', joined: now() },
      { id: 'u_ll2', name: 'Landlord 2', username: 'landlord2', email: 'landlord2@aavas.com', phone: '9849556677', password: 'landlord2-password', role: 'landlord', joined: now() },
      { id: 'u_ll3', name: 'Landlord 3', username: 'landlord3', email: 'landlord3@aavas.com', phone: '9851334455', password: 'landlord3-password', role: 'landlord', joined: now() },
      { id: 'u_1', name: 'User 1', username: 'user1', email: 'user1@aavas.com', phone: '9860112233', password: 'user1-password', role: 'user', joined: now() },
      { id: 'u_2', name: 'User 2', username: 'user2', email: 'user2@aavas.com', phone: '9843445566', password: 'user2-password', role: 'user', joined: now() },
      { id: 'u_3', name: 'User 3', username: 'user3', email: 'user3@aavas.com', phone: '9818778899', password: 'user3-password', role: 'user', joined: now() }
];

const listings = [
      L('l1', 'Sunrise Boys Hostel', 'Lalitpur', 'Hostel', 9500, 6, 'Twin sharing • Daily meals • Study hall', '4 mins walk from Sanepa Chowk', ['Meals Included', 'Fiber WiFi', 'Hot Water', 'Inverter Backup'], 'u_ll1', 4.6, 38, true, 175),
      L('l2', 'Himalayan Girls Hostel', 'Patan', 'Hostel', 11000, 4, 'Triple sharing • Meals • CCTV', 'Near Kupondole Height', ['Girls Only', 'Meals Included', 'Fiber WiFi', 'Hot Water', 'Inverter Backup'], 'u_ll1', 4.8, 52, true, 330),
      L('l3', 'Bright 2BHK Flat in Jhamsikhel', 'Lalitpur', 'Flat', 32000, 1, '2 Bedrooms • Living hall • 3rd floor', 'Behind Moksh, Jhamsikhel', ['Private Kitchen', 'Fiber WiFi', 'Hot Water', 'Bike Parking', 'Inverter Backup'], 'u_ll1', 4.7, 21, true, 200),
      L('l4', 'Sunny 1BHK near Maitidevi', 'Baneshwor', 'Flat', 19500, 2, '1 Bedroom • Kitchen • Balcony', '6 mins from Maitidevi Chowk', ['Private Kitchen', 'Fiber WiFi', 'Attached Bath', 'Hot Water'], 'u_ll2', 4.4, 17, true, 28),
      L('l5', 'Studio Flat, Tinkune', 'Baneshwor', 'Flat', 14500, 3, 'Studio • Kitchenette • 2nd floor', 'Close to Tinkune Bridge', ['Private Kitchen', 'Fiber WiFi', 'Attached Bath'], 'u_ll2', 4.2, 9, true, 260),
      L('l6', 'Quiet Private Room, Baluwatar', 'Thamel', 'Private Room', 12500, 1, 'Single room • Shared garden', '5 mins from Baluwatar Chowk', ['Attached Bath', 'Fiber WiFi', 'Hot Water'], 'u_ll2', 4.5, 14, true, 145),
      L('l7', 'Lazimpat Working Boys Hostel', 'Thamel', 'Hostel', 10500, 8, 'Twin sharing • Meals • Laundry', 'Near Lazimpat Gate', ['Meals Included', 'Fiber WiFi', 'Hot Water', 'Bike Parking'], 'u_ll2', 4.1, 26, false, 55),
      L('l8', 'Kirtipur Student Shared Room', 'Kirtipur', 'Shared Room', 6500, 3, 'Shared room • 2 beds • Study desk', '8 mins walk from TU Gate', ['Fiber WiFi', 'Hot Water'], 'u_ll3', 4.0, 31, true, 95),
      L('l9', 'Boudha View 2BHK Flat', 'Chabahil', 'Flat', 26000, 1, '2 Bedrooms • Terrace • 4th floor', '5 mins from Boudha Stupa', ['Private Kitchen', 'Fiber WiFi', 'Inverter Backup', 'Bike Parking', 'Hot Water'], 'u_ll3', 4.9, 12, true, 10),
      L('l10', 'Chabahil Single Room with Bath', 'Chabahil', 'Private Room', 8500, 2, 'Single room • Attached bath', 'Near Chabahil Chowk', ['Attached Bath', 'Fiber WiFi', 'Bike Parking'], 'u_ll3', 4.3, 19, true, 230),
      L('l11', 'Kupondole Shared Room', 'Patan', 'Shared Room', 7000, 2, 'Shared room • Cupboard • Window seat', 'Near Kupondole Chowk', ['Fiber WiFi', 'Hot Water', 'Inverter Backup'], 'u_ll1', 4.2, 11, false, 300),
      L('l12', 'Sanepa Girls Hostel', 'Lalitpur', 'Hostel', 12000, 5, 'Double sharing • Meals • Rooftop', '3 mins from Sanepa Chowk', ['Girls Only', 'Meals Included', 'Fiber WiFi', 'Hot Water'], 'u_ll3', 4.7, 44, true, 340)
];

const bookings = [
  { id: 'b1', listingId: 'l1', userId: 'u_1', landlordId: 'u_ll1', amount: 9500, status: 'held' },
  { id: 'b2', listingId: 'l4', userId: 'u_2', landlordId: 'u_ll2', amount: 19500, status: 'released' },
  { id: 'b3', listingId: 'l9', userId: 'u_3', landlordId: 'u_ll3', amount: 26000, status: 'disputed' }
];
const visits = [{ id: 'v1', listingId: 'l3', userId: 'u_1', date: soon, time: '11:00 AM' }];
const requests = [
  { id: 'r1', name: 'Bikash Shrestha', phone: '9812345678', email: 'bikash@example.com', area: 'Lalitpur', property: 'Imadol Green View Flats', message: 'I own 6 flats in Imadol and would like to list them. Free for verification on weekends.' },
  { id: 'r2', name: 'Sunita Rai', phone: '9803456789', email: 'sunita@example.com', area: 'Kirtipur', property: 'Rai Student Home', message: 'Girls hostel with 14 beds near TU.' }
];

module.exports = { users, listings, bookings, visits, requests, now };
