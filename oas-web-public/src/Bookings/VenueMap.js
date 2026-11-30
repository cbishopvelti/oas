import { useState, useEffect, useRef } from 'react';
import { Box, IconButton, Link, Stack } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import ShareIcon from '@mui/icons-material/Share';
import QRCode from 'react-qr-code';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';

// A venue's address on one line: its lines joined with commas. "" when it has none.
export const addressLine = (address) => (address || "")
  .split(/\s*\n\s*/)
  .map((line) => line.trim().replace(/,$/, ""))
  .filter(Boolean)
  .join(", ");

// What a venue's map is centred on: the pin when it has one, otherwise its
// address. Null when the venue has neither.
export const mapQuery = ({ address, latitude, longitude }) => {
  const hasPin = latitude !== null && latitude !== undefined &&
    longitude !== null && longitude !== undefined;
  const query = hasPin ? `${latitude},${longitude}` : addressLine(address);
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

const NARROW_MAP = "@container (max-width: 700px)";

// The venue's name and address, with a copy button, in the top left of the
// map. It stands in for Google's own card, which can't be changed and for a pin
// placed by coordinates only says "Place info couldn't load".
const PlaceCard = ({ name, address, query }) => {
  const [qrOpen, setQrOpen] = useState(false);
  const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

  const share = () => {
    // Rejects when the visitor closes the share sheet, which is fine
    navigator.share({ title: name, text: address ? `${name}, ${addressLine(address)}` : name, url }).catch(() => {});
  }

  return <Box sx={{
    position: "absolute", top: 10, left: 10, zIndex: 1001,
    width: 300, boxSizing: "border-box",
    maxHeight: "calc(100% - 20px)", overflowY: "auto",
    p: 1.5, backgroundColor: "#fff", color: "#222", borderRadius: "2px",
    boxShadow: "0 1px 4px rgba(0, 0, 0, 0.3)",
    // On a narrow map the card would sit on top of the pin, so it goes above the map instead
    [NARROW_MAP]: {
      position: "static", width: "auto", maxHeight: "none", flex: "none",
      boxShadow: "none", px: 0
    }
  }} data-testid="venue-place-card">
    <Box sx={{ fontWeight: "bold" }}>{name}</Box>
    {address && <Stack direction="row" spacing={0.5} sx={{ alignItems: "flex-start" }}>
      <Box sx={{ flex: 1, fontSize: "0.875rem", py: "5px", whiteSpace: "pre-line" }}>{address}</Box>
      <CopyAddress address={addressLine(address)} />
    </Stack>}
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
      <Link
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        sx={{ flex: 1, fontSize: "0.875rem" }}>Open in Google Maps</Link>
      {/* Only browsers with a share sheet, which is most phones and few desktops */}
      {typeof navigator.share === "function" && <IconButton
        size="small"
        title="Share"
        aria-label="Share"
        onClick={share}>
        <ShareIcon fontSize="small" />
      </IconButton>}
      <IconButton
        size="small"
        title={qrOpen ? "Hide QR code" : "Send to phone"}
        aria-label={qrOpen ? "Hide QR code" : "Send to phone"}
        aria-expanded={qrOpen}
        color={qrOpen ? "primary" : "default"}
        onClick={() => setQrOpen(!qrOpen)}>
        <QrCode2Icon fontSize="small" />
      </IconButton>
    </Stack>
    {qrOpen && <Box sx={{ mt: 1, textAlign: "center" }} data-testid="venue-qr">
      <QRCode value={url} size={160} />
    </Box>}
  </Box>
}

// Google's own card sits in the top left of its map, about 150px tall. The map
// is made that much taller and moved up, so the card is cut off above the top
// edge and ours shows in its place. The bottom edge, with Google's logo and
// terms, stays where it is.
const GOOGLE_CARD_HEIGHT = 160;
const MAP_HEIGHT = 350;

const MAP_ZOOM = 16;

// The embedded Google map for a query. Cutting Google's card off the top
// leaves the middle of Google's map above the middle of ours, so when the pin
// has coordinates the map is centred that far north of it, which puts the pin
// back in the middle.
const googleEmbedUrl = (query, position) => {
  let url = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${MAP_ZOOM}&output=embed`;
  if (position) {
    const degreesPerPixel = 360 / (256 * 2 ** MAP_ZOOM) * Math.cos(position.lat * Math.PI / 180);
    const centre = position.lat + GOOGLE_CARD_HEIGHT / 2 * degreesPerPixel;
    url += `&ll=${centre.toFixed(6)},${position.lng}`;
  }
  return url;
}

// A venue on Google Maps
export const VenueMap = ({ name, address, latitude, longitude }) => {
  const query = mapQuery({ address, latitude, longitude });
  const hasPin = latitude !== null && latitude !== undefined &&
    longitude !== null && longitude !== undefined;
  const frame = useRef(null);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onFullscreenChange = () => {
      setFullscreen(!!frame.current && document.fullscreenElement === frame.current);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  if (!query) {
    return null;
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (frame.current?.requestFullscreen) {
      frame.current.requestFullscreen().catch(() => {});
    }
  }

  return <Box ref={frame} sx={{
    position: "relative", display: "flex", flexDirection: "column", containerType: "inline-size",
    height: fullscreen ? "100%" : "auto", backgroundColor: "#fff",
    ...(fullscreen ? { [NARROW_MAP]: { px: 1.5 } } : {})
  }}>
    <PlaceCard name={name} address={(address || "").trim()} query={query} />
    <Box sx={{
      position: "relative", overflow: "hidden",
      ...(fullscreen ? { flex: 1, minHeight: 0 } : { height: MAP_HEIGHT })
    }}>
      <iframe
        title={`Map of ${name}`}
        src={googleEmbedUrl(query, hasPin ? { lat: latitude, lng: longitude } : null)}
        style={{
          border: 0, display: "block", position: "absolute", left: 0,
          top: -GOOGLE_CARD_HEIGHT, width: "100%", height: `calc(100% + ${GOOGLE_CARD_HEIGHT}px)`
        }}
        loading="lazy"
        referrerPolicy="no-referrer"
        allowFullScreen />
      {document.fullscreenEnabled && <IconButton
        title={fullscreen ? "Exit full screen" : "Full screen"}
        aria-label={fullscreen ? "Exit full screen" : "Full screen"}
        onClick={toggleFullscreen}
        sx={{
          position: "absolute", top: 8, right: 8, zIndex: 1001,
          backgroundColor: "#fff", color: "#333", boxShadow: 2,
          "&:hover": { backgroundColor: "#eee" }
        }}>
        {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
      </IconButton>}
    </Box>
  </Box>
}
