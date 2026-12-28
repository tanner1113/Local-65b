import { Button } from './ui';
import { printUrl } from '../lib/format';

interface PdfViewerProps {
  title: string;
  streamUrl: string;
  downloadUrl: string;
}

export function PdfViewer({ title, streamUrl, downloadUrl }: PdfViewerProps) {
  return (
    <div className="flex min-h-[28rem] flex-col overflow-hidden rounded-2xl border-2 border-slate-300 bg-slate-100">
      <div className="flex flex-wrap gap-2 border-b border-slate-300 bg-white p-3">
        <a
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-navy px-4 py-2 text-base font-bold text-white"
          href={streamUrl}
          target="_blank"
          rel="noreferrer"
        >
          Open PDF
        </a>
        <a
          className="inline-flex min-h-12 items-center justify-center rounded-xl border-2 border-navy bg-white px-4 py-2 text-base font-bold text-navy"
          href={downloadUrl}
        >
          Download
        </a>
        <Button type="button" tone="secondary" onClick={() => printUrl(streamUrl)}>
          Print
        </Button>
      </div>
      <iframe title={title} src={streamUrl} className="min-h-[24rem] w-full flex-1 bg-white" />
      <object data={streamUrl} type="application/pdf" className="hidden">
        <p className="p-4 text-base">
          This computer cannot show the PDF inside the page.{' '}
          <a className="font-bold text-navy underline" href={streamUrl} target="_blank" rel="noreferrer">
            Open the PDF
          </a>{' '}
          or use Download.
        </p>
      </object>
    </div>
  );
}
