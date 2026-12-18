import React,{useEffect,useRef,useState} from "react";
import FileUploader from "./components/FileUploader";
import MutationTable from "./components/MutationTable";
import ClonalPlots from "./components/ClonalPlots";
import { analyzeUploadedFile } from "./api";
import {SummaryCards,Pipeline,SignaturePanel,ChromosomePanel,VariantClassPanel,AllelePanel,ReadinessPanel,PathwayPanel,EvolutionPanel,SimulatorPanel,BenchmarkPanel,EvidencePanel} from "./components/AnalysisPanels";
import {MAX_FILE_SIZE,fileFormat,parseMutationText,fingerprint,exportInspection} from "./utils/mutationParser";

const groups=[
  {label:"DATA WORKSPACE",items:[["overview","▦","Overview"],["readiness","✓","Data readiness"],["variants","≡","Variant explorer"]]},
  {label:"RESEARCH MODULES",items:[["signatures","▥","Mutational signatures"],["pathways","◇","Pathway analysis"],["evolution","Y","Clonal evolution"],["simulator","↑","Resistance forecast"],["benchmark","⇄","Model benchmark"],["evidence","▤","Evidence library"]]}
];
const descriptions={
  overview:"Inspect a local mutation file and run available research modules through the loopback engine.",
  readiness:"Understand the completeness and provenance of the submitted data.",
  variants:"Filter, sort and review individual records in the input preview.",
  signatures:"Review the observed SBS96 spectrum and fitted COSMIC signature weights.",
  pathways:"Review input-dependent Reactome membership propagation.",
  evolution:"Review candidate VAF/CCF clusters and uncertainty; ancestry remains a hypothesis.",
  simulator:"Explore a user-defined relative-selection scenario, not a clinical forecast.",
  benchmark:"Review held-out synthetic signature recovery and exploratory TCGA BRCA feature-table metrics; no validated predictive lift is established.",
  evidence:"Review exact CIViC variant-and-disease records, or abstain when context is missing."
};

function App(){
  const [active,setActive]=useState("overview");
  const [file,setFile]=useState(null);
  const [data,setData]=useState(null);
  const [raw,setRaw]=useState("");
  const [hash,setHash]=useState(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [mlResult,setMlResult]=useState(null);
  const [mlBusy,setMlBusy]=useState(false);
  const [mlError,setMlError]=useState("");
  const [copyNumberFile,setCopyNumberFile]=useState(null);
  const [genomeBuild,setGenomeBuild]=useState("");
  const [territory,setTerritory]=useState("");
  const [purity,setPurity]=useState("");
  const [diseaseContext,setDiseaseContext]=useState("");
  const [selectionFactors,setSelectionFactors]=useState({});
  const requestId=useRef(0);
  const activeRequest=useRef(null);
  useEffect(()=>{window.scrollTo(0,0);},[active]);

  function invalidateRequest(){
    requestId.current+=1;
    if(activeRequest.current)activeRequest.current.abort();
    activeRequest.current=null;
  }
  function clearFile(){
    invalidateRequest();setFile(null);setCopyNumberFile(null);setData(null);setRaw("");setHash(null);setError("");setMlResult(null);setMlError("");setSelectionFactors({});
  }
  function pickFile(selected){
    if(!selected)return;
    clearFile();
    if(!["maf","vcf"].includes(fileFormat(selected.name)))return setError("Unsupported format. Choose a .maf or .vcf file.");
    if(!selected.size)return setError("The selected file is empty.");
    if(selected.size>MAX_FILE_SIZE)return setError("Maximum local file size is 25 MB.");
    setFile(selected);
  }
  async function analyzeFile(factors=selectionFactors){
    if(!file||busy)return;
    invalidateRequest();
    const currentRequest=++requestId.current;
    const controller=new AbortController();
    activeRequest.current=controller;
    setBusy(true);setError("");setMlError("");setMlResult(null);
    try{
      const buffer=await file.arrayBuffer();
      const content=new TextDecoder().decode(buffer);
      const format=fileFormat(file.name);
      const selectedSample=data?.sample||null;
      let parsed=parseMutationText(content,format,selectedSample);
      if(format==="maf"&&!parsed.sample&&parsed.samples.length===1){
        parsed=parseMutationText(content,format,parsed.samples[0]);
      }
      const digest=await fingerprint(buffer);
      if(!digest)throw new Error("This browser cannot verify the upload SHA-256; local inspection remains available.");
      setRaw(content);setHash(digest);setData(parsed);
      let sampleId=parsed.sample;
      if(format==="maf"&&!sampleId&&parsed.samples.length>1){
        setError("Select one MAF sample before running the research engine. Local inspection is still available.");
        return;
      }
      if(!sampleId)sampleId=parsed.samples[0]||"local-sample";
      const runId=globalThis.crypto?.randomUUID
        ?globalThis.crypto.randomUUID()
        :`${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setMlBusy(true);setMlError("");setMlResult(null);
      try{
        const res=await analyzeUploadedFile(file,{
          runId,sampleId,genomeBuild,territory,purity,diseaseContext,
          selectionFactors:factors,copyNumberFile,signal:controller.signal
        });
        if(currentRequest!==requestId.current)return;
        if(res.runId!==runId||res.sampleId!==sampleId||res.inputSha256!==digest){
          throw new Error("The engine response did not match this run, sample, and original file fingerprint.");
        }
        setMlResult(res);
      }catch(mlErr){
        if(mlErr.name!=="AbortError"&&currentRequest===requestId.current){
          setMlError(mlErr.response?.data?.error||mlErr.message||"Local research analysis failed.");
        }
      }finally{
        if(currentRequest===requestId.current)setMlBusy(false);
      }
    }catch(err){if(currentRequest===requestId.current)setError(err.message||"Unable to inspect file.");}
    finally{if(currentRequest===requestId.current){setBusy(false);activeRequest.current=null;}}
  }
  function changeSample(sample){
    if(!raw||!data)return;
    invalidateRequest();setMlResult(null);setMlError("");setSelectionFactors({});
    try{setData(parseMutationText(raw,data.format,sample));setError("");}
    catch(err){setError(err.message||"Unable to inspect selected sample.");}
  }
  function updateAnalysisSettings(settings){
    invalidateRequest();setMlResult(null);setMlError("");
    if(Object.prototype.hasOwnProperty.call(settings,"genomeBuild"))setGenomeBuild(settings.genomeBuild);
    if(Object.prototype.hasOwnProperty.call(settings,"territory"))setTerritory(settings.territory);
    if(Object.prototype.hasOwnProperty.call(settings,"purity"))setPurity(settings.purity);
    if(Object.prototype.hasOwnProperty.call(settings,"diseaseContext"))setDiseaseContext(settings.diseaseContext);
    if(Object.prototype.hasOwnProperty.call(settings,"copyNumberFile"))setCopyNumberFile(settings.copyNumberFile);
  }
  function changeSelectionFactor(cloneId,value){
    setSelectionFactors(current=>{
      const next={...current};
      if(value==="")delete next[cloneId];
      else next[cloneId]=Number(value);
      return next;
    });
  }
  const current=groups.flatMap(g=>g.items).find(r=>r[0]===active);
  const fileState=busy?"Inspecting":data?"Input inspected":file?"File selected":"No file loaded";
  const tableKey=(file?.name||"")+"|"+(data?.sample||"")+"|"+(data?.total||0);

  return <div className="shell">
    <a className="skip-link" href="#main-content">Skip to analysis</a>
    <header className="app-header">
      <div className="brand-group"><div className="brand-mark" aria-hidden="true"><span/><span/><span/></div><div><h1>ClonalForecaster</h1><p>MED-03 · Cancer genomics</p></div></div>
      <div className="header-right"><span className="local-label"><i className="status-dot"/> Local workspace</span><span className="header-divider"/><span className="team-name">Team Nexbyte</span></div>
    </header>
    <div className="app-layout">
      <aside className="sidebar">
        {groups.map(group=><div className="nav-group" key={group.label}><div className="nav-label">{group.label}</div><nav aria-label={group.label}>{group.items.map(([id,symbol,title])=><button type="button" key={id} className={"nav-item "+(active===id?"active":"")} aria-current={active===id?"page":undefined} onClick={()=>setActive(id)}><span className="nav-symbol" aria-hidden="true">{symbol}</span><span>{title}</span>{active===id&&<i/>}</button>)}</nav></div>)}
        <div className="sidebar-bottom"><span className="status-dot"/><div><strong>Research workspace</strong><p>Genomic input inspection</p></div></div>
      </aside>
      <main className="workspace" id="main-content">
        <div className="page-top"><div className="breadcrumb">Workbench <span>/</span> {current[2]}</div><div className={"dataset-status "+(data?"ready":"")} role="status" aria-live="polite"><i/>{fileState}</div></div>
        <div className="workspace-heading"><div><h2>{active==="overview"?"Cancer genomics overview":current[2]}</h2><p>{descriptions[active]}</p></div><button type="button" className="btn secondary export-btn" disabled={!data||busy} onClick={()=>exportInspection(data,hash)}><span aria-hidden="true">↓</span> Export inspection</button></div>
        {active==="overview"&&<>
          {!data&&<div className="hero-strip"><div className="hero-line"/><div><strong>Start with mutation calls</strong><span>Use a MAF or VCF. FASTQ, BAM and PDF reports are not accepted.</span></div><div className="hero-format"><span>.maf</span><span>.vcf</span></div></div>}
          {data&&<><div className="section-title"><h3>Input overview</h3><button type="button" className="text-button" onClick={()=>setActive("readiness")}>Data readiness →</button></div><SummaryCards data={data}/></>}
          <div className="upload-grid"><FileUploader file={file} copyNumberFile={copyNumberFile} busy={busy} error={error} data={data} genomeBuild={genomeBuild} territory={territory} purity={purity} diseaseContext={diseaseContext} onSettingsChange={updateAnalysisSettings} onPick={pickFile} onAnalyze={()=>analyzeFile({})} onClear={clearFile} onSample={changeSample}/><Pipeline data={data} busy={busy} mlResult={mlResult} mlBusy={mlBusy} mlError={mlError}/></div>
          {data?.skipped>0&&<div className="warning-message" role="status">{data.skipped.toLocaleString()} unreadable in-scope records skipped. Review input quality before proceeding.</div>}
          {!data&&<><div className="section-title"><h3>Input overview</h3><button type="button" className="text-button" onClick={()=>setActive("readiness")}>Data readiness →</button></div><SummaryCards data={data}/></>}
          <div className="two-columns"><SignaturePanel data={data} signature={mlResult?.result?.signatures} compact/><ChromosomePanel data={data}/></div>
          {data&&<><div className="two-columns"><VariantClassPanel data={data}/><AllelePanel data={data}/></div><div className="section-title"><h3>Explore the input</h3><button className="text-button" onClick={()=>setActive("variants")}>Open full explorer →</button></div><MutationTable data={data} key={tableKey}/></>}
        </>}
        {active==="readiness"&&<ReadinessPanel data={data} hash={hash}/>}
        {active==="variants"&&<MutationTable data={data} key={tableKey}/>}
        {active==="signatures"&&<><div className="two-columns"><SignaturePanel data={data} signature={mlResult?.result?.signatures}/><VariantClassPanel data={data}/></div></>}
        {active==="pathways"&&<PathwayPanel data={data} result={mlResult?.result?.pathways}/>}
        {active==="evolution"&&<><EvolutionPanel data={data} result={mlResult?.result?.clones}/><section className="panel" style={{marginTop:"1rem"}}><div className="panel-heading"><div><h2>Candidate clone tree</h2><p>Hypothesis from selected-sample VAF/CCF clusters; ancestry is not established by one bulk sample.</p></div></div><ClonalPlots clones={mlResult?.result?.clones} forecast={mlResult?.result?.forecast}/></section></>}
        {active==="simulator"&&<SimulatorPanel clones={mlResult?.result?.clones} forecast={mlResult?.result?.forecast} selectionFactors={selectionFactors} onFactorChange={changeSelectionFactor} onRun={()=>analyzeFile(selectionFactors)} busy={busy||mlBusy}/>}
        {active==="benchmark"&&<BenchmarkPanel/>}
        {active==="evidence"&&<EvidencePanel result={mlResult?.result?.evidence} diseaseContext={diseaseContext}/>}
        <footer className="research-footer"><span>ClonalForecaster · Team Nexbyte</span><span>Research use only · Not for diagnosis or treatment.</span></footer>
      </main>
    </div>
  </div>;
}
export default App;
