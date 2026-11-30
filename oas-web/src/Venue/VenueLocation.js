import { FormControl, TextField, Box, Button, Stack, IconButton, Link as MuiLink } from "@mui/material";
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import { useEffect, useRef, useState } from "react";
import { get, has } from 'lodash';

const hasValue = (value) => value !== null && value !== undefined && `${value}`.trim() !== "";

// "" or null -> null, a number in range -> that number, anything else -> NaN
export const parseCoordinate = (value, max) => {
  if (!hasValue(value)) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= max ? number : NaN;
}

// What the map is centred on: the pin when both coordinates are valid, otherwise the address.
const mapQuery = ({ address, latitude, longitude }) => {
  const lat = parseCoordinate(latitude, 90);
  const lng = parseCoordinate(longitude, 180);
  if (lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    return `${lat},${lng}`;
  }
  return hasValue(address) ? address.trim() : null;
}

// Waits for typing to stop so the map isn't reloaded on every key press
const useDebounced = (value, delay) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);
  return debounced;
}

export const VenueMap = ({ address, latitude, longitude }) => {
  const query = useDebounced(mapQuery({ address, latitude, longitude }), 700);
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

  return <Box>
    <Box ref={frame} sx={{ position: "relative", height: fullscreen ? "100%" : 350, backgroundColor: "#fff" }}>
      <iframe
        title="Venue map"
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
          position: "absolute", top: 8, right: 8,
          backgroundColor: "#fff", color: "#333", boxShadow: 2,
          "&:hover": { backgroundColor: "#eee" }
        }}>
        {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
      </IconButton>}
    </Box>
    <MuiLink
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`}
      target="_blank"
      rel="noreferrer">Open in Google Maps</MuiLink>
  </Box>
}

// Address, map and pin position for a venue. `saved` is the venue as last loaded from the server.
export const VenueLocation = ({ formData, setFormData, errors, saved }) => {
  const [editing, setEditing] = useState(false);

  const address = get(formData, "address") || "";
  const latitude = get(formData, "latitude");
  const longitude = get(formData, "longitude");
  const hasPin = hasValue(latitude) || hasValue(longitude);

  const savedId = get(saved, "id");
  const saveCount = get(formData, "saveCount");
  useEffect(() => {
    setEditing(false);
  }, [savedId, saveCount])

  const setValues = (values) => setFormData((formData) => ({ ...formData, ...values }));

  const onCoordinate = (key) => (event) => {
    // Google Maps copies a position as "51.752, -1.2577", so a paste of that fills both boxes
    const pair = event.target.value.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (pair) {
      setValues({ latitude: pair[1], longitude: pair[2] });
      return;
    }
    setValues({ [key]: event.target.value });
  }

  const latitudeInvalid = Number.isNaN(parseCoordinate(latitude, 90));
  const longitudeInvalid = Number.isNaN(parseCoordinate(longitude, 180));

  const pinUnchanged = `${latitude ?? ""}` === `${get(saved, "latitude") ?? ""}` &&
    `${longitude ?? ""}` === `${get(saved, "longitude") ?? ""}`;
  const addressChanged = address.trim() !== (get(saved, "address") || "");

  let pinText = "No address or pin set.";
  if (hasPin) {
    pinText = `Pin at ${latitude ?? ""}, ${longitude ?? ""}.`;
    if (addressChanged && pinUnchanged) {
      pinText += hasValue(address) ?
        " Saving the new address moves the pin to it." :
        "";
    }
  } else if (hasValue(address)) {
    pinText = "Pin placed from the address.";
  }

  return <>
    <FormControl fullWidth sx={{ m: 2 }}>
      <TextField
        id="address"
        label="Address"
        value={address}
        onChange={(event) => setValues({ address: event.target.value })}
        InputLabelProps={{
          shrink: true,
        }}
        error={has(errors, "address")}
        helperText={get(errors, "address", []).join(" ")}
        />
    </FormControl>

    {(hasValue(address) || hasPin) && <Box sx={{ m: 2, width: "100%" }}>
      <VenueMap address={address} latitude={latitude} longitude={longitude} />

      <Stack direction="row" spacing={2} sx={{ mt: 1, alignItems: "center", flexWrap: "wrap" }}>
        <span>{pinText}</span>
        {!editing && <Button onClick={() => setEditing(true)}>Edit pin</Button>}
        {hasPin && <Button
          title="Remove the pin position, so the pin is placed from the address again"
          onClick={() => setValues({ latitude: null, longitude: null })}>Reset pin to address</Button>}
      </Stack>

      {(editing || latitudeInvalid || longitudeInvalid || has(errors, "latitude") || has(errors, "longitude")) &&
        <Stack direction="row" spacing={2} sx={{ mt: 2 }}>
          <TextField
            id="latitude"
            label="Latitude"
            value={latitude ?? ""}
            onChange={onCoordinate("latitude")}
            InputLabelProps={{
              shrink: true,
            }}
            error={latitudeInvalid || has(errors, "latitude")}
            helperText={latitudeInvalid ?
              "Must be a number between -90 and 90" :
              get(errors, "latitude", ["You can paste a position copied from Google Maps here"]).join(" ")}
            />
          <TextField
            id="longitude"
            label="Longitude"
            value={longitude ?? ""}
            onChange={onCoordinate("longitude")}
            InputLabelProps={{
              shrink: true,
            }}
            error={longitudeInvalid || has(errors, "longitude")}
            helperText={longitudeInvalid ?
              "Must be a number between -180 and 180" :
              get(errors, "longitude", []).join(" ")}
            />
        </Stack>}
    </Box>}
  </>
}
