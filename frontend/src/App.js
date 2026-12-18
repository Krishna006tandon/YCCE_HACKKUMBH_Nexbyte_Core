import React from 'react';

function App() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <header className="border-b border-slate-800 pb-4 mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-cyan-400">
            MED-03 Oncology Decision Board
          </h1>
          <p className="text-sm text-slate-400">
            Somatic Mutational Signatures, Clonal Evolution &amp; Resistance Forecaster
          </p>
        </div>
        <span className="text-xs px-3 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
          CRA + Tailwind + Express + MongoDB
        </span>
      </header>

      <main className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-3 bg-slate-900/70 border border-slate-800 rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-2">1. Upload .VCF / .MAF File</h2>
          <p className="text-sm text-slate-400">Drag-and-drop uploader component goes here.</p>
        </section>

        <section className="lg:col-span-2 bg-slate-900/70 border border-slate-800 rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-2">2. Clonal Evolution Tree &amp; Fishplot</h2>
          <p className="text-sm text-slate-400">Plotly / D3.js visualizations go here.</p>
        </section>

        <section className="bg-slate-900/70 border border-slate-800 rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-2">3. Baseline Comparison</h2>
          <p className="text-sm text-slate-400">Top-10 Oncogene Baseline vs. Network Model.</p>
        </section>

        <section className="lg:col-span-2 bg-slate-900/70 border border-slate-800 rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-2">4. Therapy-Rotation Simulator</h2>
          <p className="text-sm text-slate-400">Schedule sliders &amp; tumor burden ODE curves.</p>
        </section>

        <section className="bg-slate-900/70 border border-slate-800 rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-2">5. Grounded Evidence (CIVIC / COSMIC / Reactome)</h2>
          <p className="text-sm text-slate-400">Verified citations panel.</p>
        </section>
      </main>
    </div>
  );
}

export default App;
