// Reference places for short Open Location Codes, rounded from GeoNames (CC BY 4.0).
// https://www.geonames.org/QA/largest-cities-in-qatar.html
const places = [
  ['Doha', 25.285, 51.531], ['Al Rayyan', 25.292, 51.424],
  ['Lusail', 25.418, 51.508], ['Al Daayen', 25.577, 51.483],
  ['Umm Salal Mohammed', 25.415, 51.406], ['Al Wakrah', 25.172, 51.603],
  ['Al Khor', 25.684, 51.506], ['Al Shahaniya', 25.371, 51.223],
  ['Dukhan', 25.425, 50.782], ['Mesaieed', 24.992, 51.551],
  ['Al Ruwais', 26.140, 51.215]
];
const alphabet = '23456789CFGHJMPQRVWX';

export function pinAddress([lat, lon]) {
  // A ten-digit Open Location Code interleaves five base-20 digit pairs.
  // One grid cell is 1/8000 degree. Work in integers at the cell boundaries.
  let north = Math.floor((Math.round(lat * 1e9) + 90e9) / 125000);
  let east = Math.floor((Math.round(lon * 1e9) + 180e9) / 125000);
  let digits = '';
  for (let pair = 0; pair < 5; pair++) {
    digits = alphabet[north % 20] + alphabet[east % 20] + digits;
    north = Math.floor(north / 20);
    east = Math.floor(east / 20);
  }
  const code = digits.slice(0, 8) + '+' + digits.slice(8);
  let nearest, shortest = Infinity;
  for (const [name, latitude, longitude] of places) {
    const dy = lat - latitude, dx = lon - longitude;
    // A four-character prefix is safely recoverable using a nearby named place.
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= 0.3) continue;
    const distance = Math.hypot(dy, dx * Math.cos(lat * Math.PI / 180));
    if (distance < shortest) { shortest = distance; nearest = name; }
  }
  return nearest ? code.slice(4) + ', ' + nearest : code + ', Qatar';
}

export function isQatarPin(p){return Array.isArray(p) && p.length===2 && p.every(Number.isFinite) && p[0]>=24.4 && p[0]<=26.3 && p[1]>=50.6 && p[1]<=51.8;}

export function devicePinControl(geolocation, locate, locationStatus, onPosition){
 let locationAttempt=0;
 function cancelLocation(){
   locationAttempt++;
   locate.disabled=false;
   locationStatus.textContent='';
 }
 function locateStudent(){
   const attempt=++locationAttempt;
   const current=()=>locate.isConnected && attempt===locationAttempt;
   if(!geolocation){
     locationStatus.textContent='Location is unavailable in this browser. Tap the map to choose your pin.';
     return;
   }
   locate.disabled=true;
   locationStatus.textContent='Finding your current location…';
   const failed=error=>{
     if(!current())return;
     locate.disabled=false;
     locationStatus.textContent=error?.code===1
       ? 'Location access is off. Tap the map or enable location in your browser.'
       : 'Couldn’t get your location. Try again or tap the map.';
   };
   try{
     geolocation.getCurrentPosition(({coords:position})=>{
       if(!current())return;
       locate.disabled=false;
       const point=[position.latitude,position.longitude];
       if(!isQatarPin(point)){
         locationStatus.textContent='Your current location is outside the booking area. Tap your lesson location in Qatar.';
         return;
       }
       onPosition(point);
       locationStatus.textContent='Pin set from your location. Drag it to adjust.';
     },failed,{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
   }catch{failed();}
 }
 locate.onclick=locateStudent;
 return {cancel:cancelLocation,request:locateStudent};
}
