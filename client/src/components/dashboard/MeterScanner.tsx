'use client';

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import ReactCrop, { type PercentCrop, type PixelCrop } from 'react-image-crop';
import { api, errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

// Keep uploaded blob images as native img elements so crop coordinates use their natural pixels.
/* eslint-disable @next/next/no-img-element */

interface SaveResult {
  reading: { id: string; readingKwh: number };
  pointsEarned: number;
  newBadges: string[];
}

interface MeterAnalysis {
  readingKwh: number;
  rawText: string;
  confidence: number;
  needsReview: boolean;
  fileStored: boolean;
}

interface Props {
  onClose: () => void;
  onSaved: () => void;
}

const initialCrop: PercentCrop = { unit: '%', x: 8, y: 30, width: 84, height: 40 };

function localDateTimeValue() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function makeCrop(image: HTMLImageElement, crop: PixelCrop): HTMLCanvasElement {
  const scaleX = image.naturalWidth / image.width;
  const scaleY = image.naturalHeight / image.height;
  const sourceWidth = Math.max(1, Math.round(crop.width * scaleX));
  const sourceHeight = Math.max(1, Math.round(crop.height * scaleY));
  const scale = Math.min(1, 2200 / Math.max(sourceWidth, sourceHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sourceWidth * scale));
  canvas.height = Math.max(1, Math.round(sourceHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser could not prepare the image.');
  context.drawImage(image, crop.x * scaleX, crop.y * scaleY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function canvasBase64(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Your browser could not prepare the cropped image.')), 'image/jpeg', 0.88);
  });
  if (blob.size > 8 * 1024 * 1024) throw new Error('The cropped image is too large to send. Choose a tighter crop.');
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the cropped image.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read the cropped image.'));
        return;
      }
      resolve(reader.result.split(',')[1] ?? '');
    };
    reader.readAsDataURL(blob);
  });
}

export function MeterScanner({ onClose, onSaved }: Props) {
  const toast = useToast();
  const imageRef = useRef<HTMLImageElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const imageUrlsRef = useRef<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [crop, setCrop] = useState<PercentCrop>(initialCrop);
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [resultValue, setResultValue] = useState('');
  const [originalValue, setOriginalValue] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dateTime, setDateTime] = useState(localDateTimeValue);
  const [decimalLastDigit, setDecimalLastDigit] = useState(false);
  const [meterReset, setMeterReset] = useState(false);
  const [consent, setConsent] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const imageUrls = imageUrlsRef.current;
    return () => {
      imageUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function chooseFile(nextFile?: File) {
    if (!nextFile) return;
    setError('');
    if (!nextFile.type.startsWith('image/')) {
      setError('Choose an image file to scan your meter.');
      return;
    }
    if (nextFile.size > 8 * 1024 * 1024) {
      setError('That image is larger than 8 MB. Choose a smaller image.');
      return;
    }
    setFile(nextFile);
    setConsent(false);
    setManualMode(false);
    setResultValue('');
    setOcrText('');
    setConfidence(null);
    setPreviewUrl('');
    const url = URL.createObjectURL(nextFile);
    imageUrlsRef.current.push(url);
    setImageUrl(url);
    setCrop(initialCrop);
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0]);
    event.target.value = '';
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    chooseFile(event.dataTransfer.files[0]);
  }

  async function recognizeDigits() {
    setError('');
    if (!consent) {
      setError('Consent to sending the cropped meter photo to Gemini before scanning.');
      return;
    }
    if (!imageRef.current || !completedCrop?.width || !completedCrop.height) {
      setError('Crop around the meter digits before scanning.');
      return;
    }
    setBusy(true);
    try {
      const cropped = makeCrop(imageRef.current, completedCrop);
      setPreviewUrl(cropped.toDataURL('image/jpeg', 0.75));
      const result = await api<MeterAnalysis>('/assistant/readings/analyse', {
        method: 'POST',
        json: { consent: true, mimeType: 'image/jpeg', fileBase64: await canvasBase64(cropped) },
      });
      setResultValue(String(result.readingKwh));
      setOriginalValue(String(result.readingKwh));
      setOcrText(result.rawText);
      setConfidence(result.confidence);
    } catch (reason) {
      const message = errorMessage(reason, 'The meter image could not be read.');
      setError(message);
      toast(message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveReading() {
    const entered = Number(resultValue);
    if (!Number.isFinite(entered) || entered < 0 || entered > 9_999_999) {
      setError('Enter a meter reading between 0 and 9,999,999.');
      return;
    }
    if (!dateTime) {
      setError('Choose the date and time shown on your meter reading.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const readingKwh = decimalLastDigit ? entered / 10 : entered;
      const saved = await api<SaveResult>('/readings', {
        method: 'POST',
        json: {
          readingKwh,
          readAt: new Date(dateTime).toISOString(),
          ...(ocrText ? { ocrRawText: ocrText } : {}),
          ...(confidence === null ? {} : { ocrConfidence: confidence }),
          manuallyCorrected: !manualMode && resultValue !== originalValue,
          isBaseline: meterReset,
        },
      });
      toast(
        saved.pointsEarned
          ? `Reading saved! +${saved.pointsEarned} points${saved.newBadges.length ? ` · New badge: ${saved.newBadges.join(', ')}` : ''}`
          : 'Reading saved successfully.',
        'success',
      );
      onSaved();
      onClose();
    } catch (reason) {
      const message = errorMessage(reason, 'Could not save your reading.');
      setError(message);
      toast(message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const confidenceTone =
    confidence === null ? '' : confidence >= 80 ? 'bg-emerald-100 text-emerald-800' : confidence >= 50 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="meter-title" className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Your weekly check-in</p>
            <h2 id="meter-title" className="mt-1 text-2xl font-black text-slate-950">Add a meter reading</h2>
            <p className="mt-1 text-sm text-slate-500">Review every reading before saving. OCR can make mistakes.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close meter scanner" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50">✕</button>
        </div>

        <div className="mt-5 flex rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Reading method">
          <button type="button" onClick={() => { setManualMode(false); setResultValue(''); }} role="tab" aria-selected={!manualMode} className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold ${!manualMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Scan a photo</button>
          <button type="button" onClick={() => { setManualMode(true); setFile(null); setImageUrl(''); setResultValue(''); setConfidence(null); setConsent(false); }} role="tab" aria-selected={manualMode} className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold ${manualMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Type manually</button>
        </div>

        {!manualMode && (
          <div className="mt-5 space-y-4">
            {!imageUrl ? (
              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={onDrop}
                className="rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/60 p-6 text-center sm:p-8"
              >
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white text-2xl shadow-sm" aria-hidden>▧</div>
                <p className="mt-3 font-bold text-slate-900">Take or choose a meter photo</p>
                <p className="mt-1 text-sm text-slate-500">Drop an image here, or use your camera. Maximum 8 MB.</p>
                <input ref={inputRef} className="sr-only" type="file" accept="image/*" capture="environment" onChange={onInputChange} aria-label="Choose meter photo" />
                <Button className="mt-4" onClick={() => inputRef.current?.click()}>Choose photo</Button>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
                <p className="mb-2 text-sm font-bold text-slate-800">Crop tightly around the digits</p>
                <div className="max-h-72 overflow-hidden rounded-xl bg-slate-900 text-center">
                  {/* The crop widget needs the loaded image dimensions to map selections accurately. */}
                  <ReactCrop crop={crop} onChange={(_, percent) => setCrop(percent)} onComplete={(completed) => setCompletedCrop(completed)} minWidth={20} minHeight={12}>
                    <img ref={imageRef} src={imageUrl} alt="Selected electricity meter" className="mx-auto max-h-72 w-auto max-w-full object-contain" onLoad={(event) => setCompletedCrop({ unit: 'px', x: event.currentTarget.width * 0.08, y: event.currentTarget.height * 0.3, width: event.currentTarget.width * 0.84, height: event.currentTarget.height * 0.4 })} />
                  </ReactCrop>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <button type="button" className="text-sm font-semibold text-slate-600 underline" onClick={() => inputRef.current?.click()}>Choose a different photo</button>
                  <input ref={inputRef} className="sr-only" type="file" accept="image/*" capture="environment" onChange={onInputChange} aria-label="Choose another meter photo" />
                  <Button onClick={recognizeDigits} loading={busy} disabled={!completedCrop || !consent}>Read with Gemini</Button>
                </div>
              </div>
            )}

            {imageUrl && <label className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-xs leading-5 text-slate-600"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 accent-emerald-700" /><span>I agree to send only this cropped meter photo to Google Gemini to read the digits. EnergiaHub does not retain the photo. I will check the result before saving.</span></label>}

            {busy && (
              <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900" aria-live="polite">Gemini is reading the cropped meter photo…</p>
            )}

            {previewUrl && <div className="flex items-center gap-3 rounded-xl border border-slate-100 p-3"><img src={previewUrl} alt="Processed meter digit crop" className="h-16 max-w-40 rounded bg-slate-100 object-contain" /><p className="text-xs text-slate-500">Enhanced crop used to recognize the meter digits.</p></div>}
          </div>
        )}

        {(manualMode || resultValue) && (
          <div className="mt-5 space-y-4 rounded-2xl border border-slate-200 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="reading-value" className="text-sm font-bold text-slate-800">Meter reading <span className="font-normal text-slate-500">(kWh)</span></label>
              {confidence !== null && <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${confidenceTone}`}>OCR confidence {Math.round(confidence)}%</span>}
            </div>
            <input id="reading-value" type="number" min="0" max="9999999" step="any" inputMode="decimal" value={resultValue} onChange={(event) => setResultValue(event.target.value)} placeholder="e.g. 12345" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-xl font-bold tabular-nums outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100" />
            <label className="flex items-start gap-3 text-sm text-slate-700"><input type="checkbox" checked={decimalLastDigit} onChange={(event) => setDecimalLastDigit(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span>Last digit is a decimal <span className="block text-xs text-slate-500">For example, 12345 becomes 1234.5 kWh.</span></span></label>
            <label className="block text-sm font-semibold text-slate-700">Reading date and time<input required type="datetime-local" value={dateTime} max={localDateTimeValue()} onChange={(event) => setDateTime(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100" /></label>
            <label className="flex items-start gap-3 text-sm text-slate-700"><input type="checkbox" checked={meterReset} onChange={(event) => setMeterReset(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span>New meter / reset <span className="block text-xs text-slate-500">Use when the meter was replaced or the counter reset.</span></span></label>
            {!manualMode && file && <button type="button" onClick={() => { setResultValue(''); setConfidence(null); }} className="text-sm font-semibold text-emerald-700 underline">Retry with a different crop</button>}
          </div>
        )}

        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          {(manualMode || resultValue) && <Button onClick={saveReading} loading={busy} disabled={!resultValue}>Confirm and save</Button>}
        </div>
      </section>
    </div>
  );
}
