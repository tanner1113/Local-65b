import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

interface PdfCanvasProps {
  url: string;
  title: string;
}

export function PdfCanvas({ url, title }: PdfCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    let cancelled = false;
    container.replaceChildren();
    setLoading(true);
    setError(null);

    void (async () => {
      const loadingTask = getDocument({ url, withCredentials: true });
      try {
        const pdf = await loadingTask.promise;
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) {
            return;
          }
          const page = await pdf.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1.25 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = 'mx-auto mb-3 max-w-full bg-white shadow';
          canvas.setAttribute('aria-label', `${title} page ${pageNumber}`);
          const context = canvas.getContext('2d');
          if (!context) {
            throw new Error('This computer cannot draw the PDF preview.');
          }
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          if (!cancelled) {
            container.appendChild(canvas);
          }
        }
        if (!cancelled) {
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'The PDF preview could not be opened.');
          setLoading(false);
        }
      } finally {
        await loadingTask.destroy().catch(() => undefined);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [title, url]);

  return (
    <div className="min-h-[24rem] overflow-auto bg-slate-100 p-3">
      {loading ? <p className="p-3 text-base text-slate-700">Opening PDF…</p> : null}
      {error ? (
        <p className="p-3 text-base text-slate-800">
          This computer cannot show the PDF inside the page. Use Open PDF or Download.
        </p>
      ) : null}
      <div ref={containerRef} />
    </div>
  );
}
