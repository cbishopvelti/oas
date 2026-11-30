import { lazy, Suspense, useState } from 'react';
import { Box, Tabs, Tab } from '@mui/material';

// Only loaded when someone opens the OpenStreetMap tab
const OsmMap = lazy(() => import('./OsmMap'));

// What a venue's map is centred on: the pin when it has one, otherwise its
// address. Null when the venue has neither.
export const mapQuery = ({ address, latitude, longitude }) => {
  const hasPin = latitude !== null && latitude !== undefined &&
    longitude !== null && longitude !== undefined;
  const query = hasPin ? `${latitude},${longitude}` : (address || "").trim();
  return query || null;
}

const MAP_TAB_KEY = "oas-venue-map";
const rememberedTab = () => {
  try {
    return window.localStorage.getItem(MAP_TAB_KEY) === "osm" ? "osm" : "google";
  } catch (error) {
    return "google";
  }
}

// A venue's map, with a tab for Google Maps and one for OpenStreetMap
export const VenueMap = ({ name, address, latitude, longitude }) => {
  const [tab, setTab] = useState(rememberedTab);
  const query = mapQuery({ address, latitude, longitude });
  if (!query) {
    return null;
  }

  const changeTab = (event, value) => {
    setTab(value);
    try {
      window.localStorage.setItem(MAP_TAB_KEY, value);
    } catch (error) {
      // Only a convenience
    }
  }

  return <Box sx={{ display: "flex", flexDirection: "column", height: 400 }}>
    <Tabs value={tab} onChange={changeTab} aria-label="Map">
      <Tab value="google" label="Google Maps" />
      <Tab value="osm" label="OpenStreetMap" />
    </Tabs>
    <Box sx={{ position: "relative", flex: 1, minHeight: 0 }}>
      {tab === "osm" && <Suspense fallback={null}>
        <OsmMap address={(address || "").trim()} latitude={latitude} longitude={longitude} />
      </Suspense>}
      {tab === "google" && <iframe
        title={`Map of ${name}`}
        src={`https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`}
        style={{ border: 0, width: "100%", height: "100%", display: "block" }}
        loading="lazy"
        referrerPolicy="no-referrer"
        allowFullScreen />}
    </Box>
  </Box>
}
