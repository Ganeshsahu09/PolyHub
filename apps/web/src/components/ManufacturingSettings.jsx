import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { decimalToInteger } from "../lib/manufacturingUnits";

const input = "mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100";
const primary = "rounded-md bg-teal-400 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-teal-300 disabled:opacity-40";
const ratesFields = [
  ["materialPaisePerKg", "Material (₹/kg)", 2],
  ["electricityPaisePerKwh", "Electricity (₹/kWh)", 2],
  ["powerWatts", "Average print power (W)", 0],
  ["machinePaisePerHour", "Machine usage (₹/hour)", 2],
  ["labourPaisePerHour", "Active labour (₹/hour)", 2],
  ["wasteBps", "Material waste (%)", 2],
  ["deliveryPaise", "Delivery per order (₹)", 2],
];
const measureFields = [
  ["scalePercent", "Scale (%)", 0],
  ["infillPercent", "Infill (%)", 0],
  ["layerMicrons", "Layer height (mm)", 3],
  ["partMg", "Part material per piece (g)", 3],
  ["supportMg", "Supports per piece (g)", 3],
  ["printSeconds", "Print time per piece (seconds)", 0],
  ["labourSeconds", "Active labour per piece (seconds)", 0],
  ["xMicrons", "Width in print orientation (mm)", 3],
  ["yMicrons", "Depth in print orientation (mm)", 3],
  ["zMicrons", "Height in print orientation (mm)", 3],
];

function NumericFields({ fields, values, onChange }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map(([key, label, digits]) => (
        <label key={key} className="text-xs text-zinc-300">{label}
          <input className={input} type="number" name={key} min="0" step={10 ** -digits} required
            value={values[key] ?? ""} onChange={event => onChange(key, event.target.value)} />
        </label>
      ))}
    </div>
  );
}

function fieldsFor(fields, initial) {
  return Object.fromEntries(fields.map(([key, , digits]) => [
    key, initial?.[key] == null ? "" : String(initial[key] / 10 ** digits),
  ]));
}

function scaledFields(fields, values) {
  const result = Object.fromEntries(fields.map(([key, , digits]) => [key, decimalToInteger(values[key], digits)]));
  if (Object.values(result).some(value => value === null)) {
    throw new Error("Enter each value using the displayed unit and decimal precision.");
  }
  return result;
}

function Materials({ materials, value, onChange }) {
  return <label className="block text-xs text-zinc-300">Material
    <select className={input} required value={value} onChange={event => onChange(event.target.value)}>
      <option value="">Select a material</option>
      {materials.map(material => <option key={material}>{material}</option>)}
    </select>
  </label>;
}

function RateForm({ material, initial, onSaved }) {
  const [values, setValues] = useState(() => fieldsFor(ratesFields, initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await api.put("/manufacturing/rates", { material, ...scaledFields(ratesFields, values) });
      onSaved(saved);
      setMessage("Manufacturing rates saved.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-3">
    <NumericFields fields={ratesFields} values={values} onChange={(key, value) => setValues(old => ({ ...old, [key]: value }))} />
    <p className="text-xs text-zinc-400">Waste applies to the part and supports. Delivery is a flat amount for the order.</p>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {message && <p role="status" className="text-sm text-teal-300">{message}</p>}
    <button className={primary} disabled={busy}>{busy ? "Saving…" : "Save material rates"}</button>
  </form>;
}

function MeasurementForm({ initial, models, materials, onSaved }) {
  const [modelId, setModelId] = useState(initial?.modelId ?? "");
  const [material, setMaterial] = useState(initial?.material ?? "");
  const [source, setSource] = useState(initial?.source ?? "");
  const [reference, setReference] = useState(initial?.reference ?? "");
  const [values, setValues] = useState(() => fieldsFor(measureFields, { scalePercent: 100, ...initial }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await api.put("/manufacturing/measurements", {
        modelId, material, source, reference: reference.trim(), ...scaledFields(measureFields, values),
      });
      onSaved({ ...saved, model: models.find(model => model.id === modelId) });
      setMessage("Measurements saved for this print configuration.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="text-xs text-zinc-300">Catalog model
        <select className={input} required value={modelId} onChange={event => {
          const model = models.find(item => item.id === event.target.value);
          setModelId(event.target.value);
          setValues(old => ({
            ...old, xMicrons: Number(old.scalePercent) === 100 ? model?.boundingBoxX?.toFixed(3) ?? "" : "",
            yMicrons: Number(old.scalePercent) === 100 ? model?.boundingBoxY?.toFixed(3) ?? "" : "",
            zMicrons: Number(old.scalePercent) === 100 ? model?.boundingBoxZ?.toFixed(3) ?? "" : "",
          }));
        }}>
          <option value="">Select a published model</option>
          {models.map(model => <option key={model.id} value={model.id}>{model.title}</option>)}
        </select>
      </label>
      <Materials materials={materials} value={material} onChange={setMaterial} />
      <label className="text-xs text-zinc-300">Measurement source
        <select className={input} required value={source} onChange={event => setSource(event.target.value)}>
          <option value="">Select a source</option>
          <option value="SLICER">Slicer estimate</option>
          <option value="MEASURED">Reviewed print measurement</option>
          <option value="GEOMETRY_ESTIMATE">Geometry estimate (unverified)</option>
        </select>
      </label>
    </div>
    <NumericFields fields={measureFields} values={values} onChange={(key, value) => setValues(old => ({
      ...old, [key]: value, ...(key === "scalePercent" ? { xMicrons: "", yMicrons: "", zMicrons: "" } : {}),
    }))} />
    <label className="block text-xs text-zinc-300">Slicer profile or measurement reference
      <input className={input} required maxLength={240} value={reference} onChange={event => setReference(event.target.value)} />
    </label>
    <p className="text-xs text-zinc-400">Use measurements at this exact scale and orientation. Record per-piece values, including support material and print time.</p>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {message && <p role="status" className="text-sm text-teal-300">{message}</p>}
    <button className={primary} disabled={busy || !reference.trim()}>{busy ? "Saving…" : "Save measurements"}</button>
  </form>;
}

function measurementKey(row) {
  return [row.modelId, row.material, row.infillPercent, row.layerMicrons, row.scalePercent].join("/");
}

export default function ManufacturingSettings({ profile }) {
  const [material, setMaterial] = useState("");
  const [rateRows, setRateRows] = useState([]);
  const [measurements, setMeasurements] = useState([]);
  const [models, setModels] = useState([]);
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    Promise.all([api.get("/manufacturing/rates"), api.get("/manufacturing/measurements"), api.get("/catalog/models")])
      .then(([rates, measured, listings]) => {
        if (active) { setRateRows(rates); setMeasurements(measured); setModels(listings); }
      }).catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const materials = [...new Set((profile?.materialsSupported ?? []).map(value => value.trim().toUpperCase()).filter(Boolean))];
  const selected = materials.includes(material) ? material : materials[0] ?? "";
  const savedRate = rateRows.find(row => row.material === selected);
  const measurement = measurements.find(row => measurementKey(row) === editing);

  return (
    <details className="space-y-5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
      <summary className="cursor-pointer font-semibold text-zinc-100">Manufacturing rates and measurements</summary>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {loading ? <p role="status" className="text-sm text-zinc-400">Loading manufacturing settings…</p> : materials.length ? <>
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Rate card</h2>
          <Materials materials={materials} value={selected} onChange={setMaterial} />
          <RateForm key={selected} material={selected} initial={savedRate}
            onSaved={saved => setRateRows(old => [...old.filter(row => row.material !== saved.material), saved])} />
        </section>
        <section className="space-y-3 border-t border-zinc-800 pt-4">
          <h2 className="text-sm font-semibold">Print measurements</h2>
          {measurements.length > 0 && <label className="block text-xs text-zinc-300">Load a saved configuration
            <select className={input} value={editing} onChange={event => setEditing(event.target.value)}>
              <option value="">New configuration</option>
              {measurements.map(row => <option key={measurementKey(row)} value={measurementKey(row)}>
                {row.model?.title ?? row.modelId} · {row.material} · {row.scalePercent}% scale · {row.infillPercent}% infill · {row.layerMicrons / 1000} mm
              </option>)}
            </select>
          </label>}
          <MeasurementForm key={editing} initial={measurement} models={models} materials={materials} onSaved={saved => {
            setMeasurements(old => [saved, ...old.filter(row => measurementKey(row) !== measurementKey(saved))]);
          }} />
        </section>
      </> : <p className="text-sm text-zinc-400">Add supported materials in your printer profile to configure pricing.</p>}
    </details>
  );
}
