'use client';

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import ReactCrop, { type PercentCrop, type PixelCrop } from 'react-image-crop';
import { createWorker, PSM, type Worker } from 'tesseract.js';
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

function makeVariants(image: HTMLImageElement, crop: PixelCrop): HTMLCanvasElement[] {
  const scaleX = image.naturalWidth / image.width;
  const scaleY = image.naturalHeight / image.height;
  const width = Math.max(1, Math.round(crop.width * scaleX));
  const height = Math.max(160, Math.round(crop.height * scaleY));
  const source = document.createElement('canvas');
  source.width = Math.max(1, Math.round(crop.width * scaleX));
  source.height = Math.max(1, Math.round(crop.height * scaleY));
  const sourceContext = source.getContext('2d');
  if (!sourceContext) throw new Error('Your browser could not prepare the image.');
  sourceContext.drawImage(
    image,
    Math.round(crop.x * scaleX),
    Math.round(crop.y * scaleY),
    source.width,
    source.height,
    0,
    0,
    source.width,
    source.height,
  );

  const normal = document.createElement('canvas');
  normal.width = width;
  normal.height = height;
  const context = normal.getContext('2d');
  if (!context) throw new Error('Your browser could not prepare the image.');
  context.imageSmoothingEnabled = true;
  context.drawImage(source, 0, 0, width, height);
  const imageData = context.getImageData(0, 0, width, height);
  const histogram = new Array<number>(256).fill(0);
  let minimum = 255;
  let maximum = 0;
  for (let index = 0; index < imageData.data.length; index += 4) {
    const gray = Math.round(imageData.data[index] * 0.299 + imageData.data[index + 1] * 0.587 + imageData.data[index + 2] * 0.114);
    imageData.data[index] = gray;
    imageData.data[index + 1] = gray;
    imageData.data[index + 2] = gray;
    histogram[gray] += 1;
    minimum = Math.min(minimum, gray);
    maximum = Math.max(maximum, gray);
  }
  const contrastRange = Math.max(1, maximum - minimum);
  const stretchedHistogram = new Array<number>(256).fill(0);
  for (let index = 0; index < imageData.data.length; index += 4) {
    const stretched = Math.round(((imageData.data[index] - minimum) / contrastRange) * 255);
    imageData.data[index] = stretched;
    imageData.data[index + 1] = stretched;
    imageData.data[index + 2] = stretched;
    stretchedHistogram[stretched] += 1;
  }
  const otsuThreshold = getOtsuThreshold(stretchedHistogram, width * height);
  const thresholded = document.createElement('canvas');
  thresholded.width = width;
  thresholded.height = height;
  const thresholdContext = thresholded.getContext('2d');
  const inverted = document.createElement('canvas');
  inverted.width = width;
  inverted.height = height;
  const invertedContext = inverted.getContext('2d');
  if (!thresholdContext || !invertedContext) throw new Error('Your browser could not prepare the image.');
  const thresholdData = thresholdContext.createImageData(width, height);
  const invertedData = invertedContext.createImageData(width, height);
  for (let index = 0; index < imageData.data.length; index += 4) {
    const value = imageData.data[index] > otsuThreshold ? 255 : 0;
    thresholdData.data[index] = value;
    thresholdData.data[index + 1] = value;
    thresholdData.data[index + 2] = value;
    thresholdData.data[index + 3] = 255;
    invertedData.data[index] = 255 - value;
    invertedData.data[index + 1] = 255 - value;
    invertedData.data[index + 2] = 255 - value;
    invertedData.data[index + 3] = 255;
  }
  thresholdContext.putImageData(thresholdData, 0, 0);
  invertedContext.putImageData(invertedData, 0, 0);
  return [normal, thresholded, inverted];
}

function getOtsuThreshold(histogram: number[], total: number) {
  let sum = 0;
  for (let value = 0; value < histogram.length; value += 1) sum += value * histogram[value];
  let backgroundWeight = 0;
  let backgroundSum = 0;
  let bestVariance = -1;
  let threshold = 127;
  for (let value = 0; value < histogram.length; value += 1) {
    backgroundWeight += histogram[value];
    if (!backgroundWeight) continue;
    const foregroundWeight = total - backgroundWeight;
    if (!foregroundWeight) break;
    backgroundSum += value * histogram[value];
    const backgroundMean = backgroundSum / backgroundWeight;
    const foregroundMean = (sum - backgroundSum) / foregroundWeight;
    const variance = backgroundWeight * foregroundWeight * (backgroundMean - foregroundMean) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = value;
    }
  }
  return threshold;
}

export function MeterScanner({ onClose, onSaved }: Props) {
  const toast = useToast();
  const workerRef = useRef<Worker | null>(null);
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
  const [manualMode, setManualMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    const imageUrls = imageUrlsRef.current;
    return () => {
      imageUrls.forEach((url) => URL.revokeObjectURL(url));
      if (workerRef.current) void workerRef.current.terminate();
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
    setManualMode(false);
    setResultValue('');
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
    if (!imageRef.current || !completedCrop?.width || !completedCrop.height) {
      setError('Crop around the meter digits before scanning.');
      return;
    }
    setBusy(true);
    setProgress(0);
    try {
      const variants = makeVariants(imageRef.current, completedCrop);
      setPreviewUrl(variants[0].toDataURL('image/png'));
      if (!workerRef.current) {
        workerRef.current = await createWorker('eng', 1, {
          logger: (message) => {
            if (message.status === 'recognizing text' && typeof message.progress === 'number') {
              setProgress(Math.round(message.progress * 100));
            }
          },
        });
      }
      await workerRef.current.setParameters({
        tessedit_char_whitelist: '0123456789.',
        tessedit_pageseg_mode: PSM.SINGLE_LINE,
      });
      const results: { text: string; confidence: number; value: string }[] = [];
      for (let index = 0; index < variants.length; index += 1) {
        const recognition = await workerRef.current.recognize(variants[index]);
        const text = recognition.data.text.trim();
        const candidate = text.match(/\d+(?:\.\d+)?/g)?.find((value) => {
          const digits = value.replace(/\D/g, '');
          return digits.length >= 3 && digits.length <= 8;
        });
        if (candidate) results.push({ text, confidence: recognition.data.confidence, value: candidate });
        setProgress(Math.round(((index + 1) / variants.length) * 100));
      }
      results.sort((a, b) => b.confidence - a.confidence);
      const best = results[0];
      if (!best) {
        setError('Could not confidently read 3–8 meter digits. Try a tighter crop or enter the reading manually.');
        return;
      }
      setResultValue(best.value);
      setOriginalValue(best.value);
      setOcrText(best.text);
      setConfidence(best.confidence);
    } catch (reason) {
      const message = errorMessage(reason, 'The meter image could not be read.');
      if (workerRef.current) {
        await workerRef.current.terminate();
        workerRef.current = null;
      }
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
          <button type="button" onClick={() => { setManualMode(true); setFile(null); setImageUrl(''); setResultValue(''); setConfidence(null); }} role="tab" aria-selected={manualMode} className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold ${manualMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Type manually</button>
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
                  <Button onClick={recognizeDigits} loading={busy} disabled={!completedCrop}>Read digits</Button>
                </div>
              </div>
            )}

            {busy && (
              <div className="rounded-xl bg-emerald-50 p-3" aria-live="polite">
                <div className="flex justify-between text-xs font-bold text-emerald-900"><span>Reading your meter…</span><span>{progress}%</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${progress}%` }} /></div>
              </div>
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
