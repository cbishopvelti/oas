import { useState, useEffect, useRef } from 'react';
import { Box, IconButton } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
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
