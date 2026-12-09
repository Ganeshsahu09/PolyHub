'use strict';

const source = {
  p1s: 'https://cdn1.bambulab.com/documentation/quick-start-59b0cefdc0fc4/P1S/English%20version-Quick%20Start%20Guide%20for%20P1S.pdf#page=13',
  mk4s: 'https://www.prusa3d.com/product/original-prusa-mk4s-kit/',
  a1: 'https://cdn1.bambulab.com/documentation/quick-start-a75adcb1d5d5e/Quick%20Start%20Guide%20for%20A1.pdf#page=22',
  ke: 'https://cdn.creality.com/ow/official/8b3ce46c-754d-4a8c-b5c2-8003b9f5e374.pdf#page=24',
  mini: 'https://cdn1.bambulab.com/documentation/quick-start-f507128172bdf/Quick%20start%20guide%20-%20A1%20mini-EN.pdf#page=14',
};

const printers = [
  { name: 'Lower Parel Print Studio', area: 'Lower Parel', model: 'Bambu Lab P1S', specs: source.p1s,
    dimensions: [256,256,256], materials: ['PLA','PETG','ABS','TPU'], latitude:19.0024, longitude:72.8281,
    radius:42, days:2, capacity:12, watts:135, machine:5500, labour:24000, delivery:8300, decisions:['approve'] },
  { name: 'Chembur Model Workshop', area: 'Chembur', model: 'Original Prusa MK4S', specs: source.mk4s,
    dimensions: [250,210,220], materials: ['PLA','PETG','TPU'], latitude:19.0622, longitude:72.9005,
    radius:39, days:3, capacity:11, watts:110, machine:6200, labour:22500, delivery:9200, decisions:['reject','approve'] },
  { name: 'Thane Prototype Desk', area: 'Thane West', model: 'Bambu Lab A1', specs: source.a1,
    dimensions: [256,256,256], materials: ['PLA','PETG','TPU'], latitude:19.2051, longitude:72.9711,
    radius:40, days:2.5, capacity:10, watts:105, machine:4600, labour:20000, delivery:10000, decisions:['approve'] },
  { name: 'Vashi Fabrication Desk', area: 'Vashi', model: 'Creality Ender-3 V3 KE', specs: source.ke,
    dimensions: [220,220,240], materials: ['PLA','PETG','TPU'], latitude:19.0754, longitude:72.9989,
    radius:30, days:3.5, capacity:7, watts:95, machine:4200, labour:18500, delivery:8500, decisions:['pending'] },
  { name: 'Andheri Short Runs', area: 'Andheri West', model: 'Bambu Lab A1 mini', specs: source.mini,
    dimensions: [180,180,180], materials: ['PLA','PETG','TPU'], latitude:19.1311, longitude:72.8335,
    radius:27, days:4, capacity:6, watts:80, machine:4200, labour:19000, delivery:7500, decisions:['revoke'] },
];

const designers = ['Aarohi Kulkarni', 'Dev Malhotra', 'Isha Mehta', 'Kabir Naik', 'Meera Shah'];
const buyers = [
  ['Riya Desai','Dadar','400014',19.0194,72.8427], ['Neil Joshi','Bandra','400050',19.0596,72.8295],
  ['Anvi Patil','Chembur','400071',19.0550,72.8997], ['Ved Rao','Vashi','400703',19.0746,72.9977],
  ['Nisha Shetty','Andheri','400053',19.1322,72.8368], ['Ishan Borkar','Powai','400076',19.1197,72.9078],
  ['Sara Merchant','Ghatkopar','400077',19.0808,72.9101], ['Dhruv Shah','Mulund','400080',19.1695,72.9568],
  ['Tara Kulkarni','Thane','400601',19.1964,72.9705], ['Om Fernandes','Nerul','400706',19.0328,73.0180],
];

function accounts() {
  return [
    ...buyers.map(([name]) => ({ name, role:'BUYER', type:'buyer' })),
    ...designers.map(name => ({ name, role:'DESIGNER', type:'designer' })),
    ...printers.map(({ name }) => ({ name, role:'PRINTER_OWNER', type:'printer' })),
  ].map((profile, i) => {
    const number = String((i < 10 ? i : (i-10)%5) + 1).padStart(2,'0');
    return { ...profile, key:profile.type+'-'+number, email:profile.type+'.'+number+'@polyhub-demo.test' };
  });
}

const targets = [
  'PENDING','MATCHED','PRINTING','DELIVERED','PACKAGED','PRINT_COMPLETED','CANCELLED',
  'SHIPPED','QUALITY_PASSED','DISPUTED','PENDING','MATCHED','PRINTING','DELIVERED',
  'PACKAGED','PRINT_COMPLETED','CANCELLED','SHIPPED','QUALITY_PASSED','DISPUTED',
  'PENDING','MATCHED','PRINTING','DELIVERED','PACKAGED','SHIPPED','PENDING','DELIVERED',
];

module.exports = { accounts, printers, buyers, targets };
