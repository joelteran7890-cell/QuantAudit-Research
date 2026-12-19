import { useEffect, useState } from 'react';
import { Copy, Download } from 'lucide-react';

interface PyFile {
  filename: string;
  content: string;
}

export function PythonCodeView() {
  const [files, setFiles] = useState<PyFile[]>([]);
  const [activeFile, setActiveFile] = useState('data_loader.py');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/python-files')
      .then((r) => r.json())
      .then((d: { files: PyFile[] }) => {
        if (d.files?.length) {
          setFiles(d.files);
          setActiveFile(d.files[0].filename);
        }
      })
      .catch(() => {});
  }, []);

  const current = files.find((f) => f.filename === activeFile);

  const handleCopy = async () => {
    if (!current) return;
    await navigator.clipboard.writeText(current.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = () => {
    if (!current) return;
    const blob = new Blob([current.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = current.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="pb-5 border-b border-slate-800 space-y-1">
        <h1 className="text-2xl font-semibold text-slate-100">
          Arquitectura Modular en Python (Lista para Producción)
        </h1>
        <p className="text-sm text-slate-400">
          Código tipado con Polars, NumPy, Numba, SciPy, Statsmodels, Ripser (TDA) y almacenamiento Parquet particionado.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg">
          {files.map((f) => (
            <button
              key={f.filename}
              type="button"
              onClick={() => setActiveFile(f.filename)}
              className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeFile === f.filename ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.filename}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0F172A] border border-slate-800 rounded-lg text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar .py
          </button>
        </div>
      </div>

      <div className="min-w-0 w-full bg-[#050810] text-slate-100 border border-slate-800 rounded-lg overflow-hidden">
        <pre className="w-full p-5 text-xs font-mono leading-relaxed overflow-x-auto max-h-[640px]">
          <code>{current?.content ?? 'Cargando módulo...'}</code>
        </pre>
      </div>
    </div>
  );
}
