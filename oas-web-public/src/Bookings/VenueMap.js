import { useState, useEffect, useRef } from 'react';
import { Box, IconButton, Dialog, DialogTitle, DialogContent } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import CloseIcon from '@mui/icons-material/Close';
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

// The icons are drawn on a 24px grid. At the small 20px size, in the default
// mid grey, their fine lines fall between pixels and look blurred, so they
// are shown at 24px in the text colour.
const iconButtonSx = { color: "text.primary" };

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
    sx={iconButtonSx}
    title={copied ? "Copied" : `Copy address: ${address}`}
    aria-label={copied ? "Address copied" : "Copy address"}
    onClick={onClick}>
    {copied ? <CheckIcon color="success" /> : <ContentCopyIcon />}
  </IconButton>
}

// The link that opens a map query in Google Maps
export const mapUrl = (query) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

// A button that shares the venue's Google Maps link through the device's share
// sheet. Browsers without one (most desktop ones) get the link copied instead.
export const ShareMap = ({ name, address, query }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timeout = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);

  const canShare = typeof navigator.share === "function";
  const url = mapUrl(query);

  const onClick = async () => {
    if (canShare) {
      // Rejects when the visitor closes the share sheet, which is fine
      navigator.share({ title: name, text: address ? `${name}, ${address}` : name, url }).catch(() => {});
      return;
    }
    try {
      await copyText(url);
      setCopied(true);
    } catch (error) {
      console.error("Could not copy the map link", error);
    }
  }

  const label = copied ? "Map link copied" : (canShare ? "Share" : "Copy map link");
  return <IconButton size="small" sx={iconButtonSx} title={label} aria-label={label} onClick={onClick}>
    {copied ? <CheckIcon color="success" /> : <ShareIcon />}
  </IconButton>
}

// A button that shows a QR code of the venue's Google Maps link, to open it on a phone
export const MapQrCode = ({ name, query }) => {
  const [open, setOpen] = useState(false);

  return <>
    <IconButton
      size="small"
      sx={iconButtonSx}
      title="Send to phone"
      aria-label="Send to phone"
      onClick={() => setOpen(true)}>
      <QrCode2Icon />
    </IconButton>
    <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby="map-qr-title">
      <DialogTitle id="map-qr-title" sx={{ pr: 6 }}>
        {name}
        <IconButton
          title="Close"
          aria-label="Close"
          onClick={() => setOpen(false)}
          sx={{ position: "absolute", top: 8, right: 8 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ textAlign: "center" }}>
        {/* White behind the code, whatever the theme, so cameras can read it */}
        <Box sx={{ display: "inline-block", p: 2, backgroundColor: "#fff", lineHeight: 0 }} data-testid="venue-qr">
          <QRCode value={mapUrl(query)} size={256} style={{ maxWidth: "100%", height: "auto" }} />
        </Box>
      </DialogContent>
    </Dialog>
  </>
}

// A venue on Google Maps. `height` is any CSS height, so "100%" fills the container.
export const VenueMap = ({ name, address, latitude, longitude, height = 350 }) => {
  const query = mapQuery({ address, latitude, longitude });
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

  return <Box ref={frame} sx={{ position: "relative", height: fullscreen ? "100%" : height, backgroundColor: "#fff" }}>
    <iframe
      title={`Map of ${name}`}
      src={`https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`}
      style={{ border: 0, width: "100%", height: "100%", display: "block" }}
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
}
