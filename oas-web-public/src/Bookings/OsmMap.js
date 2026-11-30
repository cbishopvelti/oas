import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const PIN_SIZE = 48;
// The tip of the pin, not its middle, marks the spot
const PIN_TIP = [PIN_SIZE / 2, PIN_SIZE * 22 / 24];
const PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${PIN_SIZE}" height="${PIN_SIZE}"
  style="display: block; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5));">
  <path fill="#d32f2f" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
  <circle fill="#fff" cx="12" cy="9" r="2.5"/>
</svg>`;

// Where OpenStreetMap thinks an address is: { lat, lng }, or null when it has no idea
const addressLookups = new Map();
const lookupAddress = (address) => {
  if (!addressLookups.has(address)) {
    const lookup = fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(address)}`)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`)))
      .then((results) => {
        const lat = Number(results[0]?.lat);
        const lng = Number(results[0]?.lon);
        return results.length && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
      })
      .catch(() => {
        // Not remembered, so the next look at this address tries again
        addressLookups.delete(address);
        return null;
      });
    addressLookups.set(address, lookup);
  }
  return addressLookups.get(address);
}

// An OpenStreetMap map with a pin on the venue: at its coordinates when it
// has them, otherwise where OpenStreetMap finds its address.
const OsmMap = ({ address, latitude, longitude }) => {
  const container = useRef(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let stale = false;
    // The venue's card is in the top left, so the zoom buttons go on the right
    const map = L.map(container.current, { center: { lat: 54, lng: -2.5 }, zoom: 5, zoomControl: false });
    L.control.zoom({ position: "topright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    const show = (position) => {
      map.setView(position, 17, { animate: false });
      L.marker(position, {
        icon: L.divIcon({ html: PIN_SVG, className: "", iconSize: [PIN_SIZE, PIN_SIZE], iconAnchor: PIN_TIP }),
        interactive: false,
        keyboard: false
      }).addTo(map);
    }

    setNotFound(false);
    if (latitude !== null && latitude !== undefined && longitude !== null && longitude !== undefined) {
      show({ lat: latitude, lng: longitude });
    } else if (address) {
      lookupAddress(address).then((found) => {
        if (stale) {
          return;
        }
        setNotFound(!found);
        found && show(found);
      });
    }

    // The row opening and window resizes change the size of the map
    const resized = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    resized.observe(container.current);

    return () => {
      stale = true;
      resized.disconnect();
      map.remove();
    }
  }, [address, latitude, longitude]);

  return <>
    <div ref={container} data-testid="venue-osm-map" style={{ width: "100%", height: "100%" }} />
    {notFound && <div style={{
      position: "absolute", left: 8, bottom: 24, zIndex: 1000,
      padding: "4px 8px", backgroundColor: "#fff", color: "#333", borderRadius: 4,
      boxShadow: "0 1px 4px rgba(0, 0, 0, 0.3)"
    }}>OpenStreetMap couldn't find this address.</div>}
  </>
}

export default OsmMap;
