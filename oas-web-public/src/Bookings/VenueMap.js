import { lazy, Suspense, useState, useEffect } from 'react';
import { Box, Tabs, Tab, IconButton, Link, Stack } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';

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

const copyText = async (text) => {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Older browsers, and pages not served over https
  const input = document.createElement("textarea");
  input.value = text;
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  try {
    if (!document.execCommand("copy")) {
      throw new Error("copy failed");
    }
  } finally {
    document.body.removeChild(input);
  }
}

export const CopyAddress = ({ address }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timeout = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);

  const onClick = async () => {
    try {
      await copyText(address);
      setCopied(true);
    } catch (error) {
      console.error("Could not copy the address", error);
    }
  }

  return <IconButton
    size="small"
    title={copied ? "Copied" : `Copy address: ${address}`}
    aria-label={copied ? "Address copied" : "Copy address"}
    onClick={onClick}>
    {copied ? <CheckIcon fontSize="small" color="success" /> : <ContentCopyIcon fontSize="small" />}
  </IconButton>
}

// The venue's name and address, with a copy button, in the top left of the
// map. Google's own card sits there on its map and can't be changed (for a
// pin placed by coordinates it only says "Place info couldn't load"), so this
// one covers it.
const PlaceCard = ({ name, address, query }) => <Box sx={{
  position: "absolute", top: 10, left: 10, zIndex: 1001,
  width: 300, maxWidth: "calc(100% - 20px)", minHeight: 110, boxSizing: "border-box",
  p: 1.5, backgroundColor: "#fff", color: "#222", borderRadius: "2px",
  boxShadow: "0 1px 4px rgba(0, 0, 0, 0.3)"
}} data-testid="venue-place-card">
  <Box sx={{ fontWeight: "bold" }}>{name}</Box>
  {address && <Stack direction="row" spacing={0.5} sx={{ alignItems: "flex-start" }}>
    <Box sx={{ flex: 1, fontSize: "0.875rem", py: "5px" }}>{address}</Box>
    <CopyAddress address={address} />
  </Stack>}
  <Link
    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`}
    target="_blank"
    rel="noopener noreferrer"
    sx={{ fontSize: "0.875rem" }}>Open in Google Maps</Link>
</Box>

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
      <PlaceCard name={name} address={(address || "").trim()} query={query} />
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
