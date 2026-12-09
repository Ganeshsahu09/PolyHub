import { useState } from "react";

export default function LocationPointFields({ point, onChange, disabled, label }) {
  const [message, setMessage] = useState("");
  const [locating, setLocating] = useState(false);
  function locate() {
    if (!navigator.geolocation) {
      setMessage("Enter coordinates from a map pin for this address.");
      return;
    }
    setLocating(true);
    setMessage("");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocating(false);
      onChange({ latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) });
    }, () => {
      setLocating(false);
      setMessage("Location is unavailable. Enter the coordinates from your map pin.");
    }, { timeout: 8000 });
  }

  return <fieldset disabled={disabled} className="space-y-2">
    <legend className="text-sm font-medium text-zinc-200">{label}</legend>
    <div className="grid grid-cols-2 gap-2">
      {[["latitude", "Latitude", 90], ["longitude", "Longitude", 180]].map(([key, title, max]) => (
        <label key={key} className="text-xs text-zinc-300">{title}
          <input type="number" min={-max} max={max} step="0.000001" value={point[key]}
            className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            onChange={event => onChange({ ...point, [key]: event.target.value })} />
        </label>
      ))}
    </div>
    <button type="button" onClick={locate} disabled={locating} className="text-xs text-teal-300 hover:underline disabled:opacity-50">
      {locating ? "Finding location…" : "Use my location if I am at this address"}
    </button>
    {message && <p role="status" className="text-xs text-zinc-400">{message}</p>}
  </fieldset>;
}
