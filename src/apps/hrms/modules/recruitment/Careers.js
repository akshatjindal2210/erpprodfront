"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Briefcase, Building2, CheckCircle2, ChevronRight, Clock, FileText, IndianRupee, Loader2, MapPin } from "lucide-react";

import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { uploadUrl } from "@/lib/documents";
import RichTextDisplay from "@/apps/task/lib/ui/common/RichTextDisplay";
import { recruitmentService } from "@/apps/hrms/lib/services/hrms";
import { CandidateFields, DynamicFields, EMPTY_CANDIDATE, Field, FilePickBox, RESUME_ACCEPT, candidateErrors, modeOf } from "./CandidateForm";

/** Text comes from the backend. */
function JobFacts({ job }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
      <span className="flex items-center gap-1.5"><Building2 size={14} className="text-slate-400" />{job.department}</span>
      {job.location ? <span className="flex items-center gap-1.5"><MapPin size={14} className="text-slate-400" />{job.location}</span> : null}
      <span className="flex items-center gap-1.5"><Briefcase size={14} className="text-slate-400" />{job.jobtypedisplay}</span>
      <span className="flex items-center gap-1.5"><Clock size={14} className="text-slate-400" />{job.experiencedisplay}</span>
      {job.salarydisplay ? <span className="flex items-center gap-1.5"><IndianRupee size={14} className="text-slate-400" />{job.salarydisplay}</span> : null}
    </div>
  );
}

export function CareersListPage() {
  const [jobs, setJobs] = useState(null);

  useEffect(() => {
    recruitmentService
      .publicJobs()
      .then((res) => setJobs(res.data))
      .catch(() => setJobs([]));
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-800">Open positions</h1>
        <p className="text-sm text-slate-500 mt-1 mb-6">Find a role that fits you and apply in a few minutes.</p>
        {jobs === null ? (
          <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-slate-300" /></div>
        ) : jobs.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 bg-white border border-slate-200 rounded-2xl">No open positions right now.</div>
        ) : (
          <div className="space-y-3">
            {jobs.map((job) => (
              <Link
                key={job.slug}
                href={`/careers/${job.slug}`}
                className="block bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 hover:shadow-md transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-500 mb-1">Job No. {job.slug}</p>
                    <h2 className="text-lg font-semibold text-slate-800">{job.title}</h2>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 text-sm font-semibold text-indigo-600">
                    Apply <ChevronRight size={16} />
                  </span>
                </div>
                <div className="mt-2"><JobFacts job={job} /></div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

export function PublicApplyPage({ slug }) {
  const [job, setJob] = useState(null);
  const [state, setState] = useState("loading"); // loading | open | closed | error | done
  const [candidate, setCandidate] = useState(EMPTY_CANDIDATE);
  const [answers, setAnswers] = useState({});
  const [resume, setResume] = useState(null);
  const [honeypot, setHoneypot] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [appno, setAppno] = useState(null);

  useEffect(() => {
    recruitmentService
      .publicJob(slug)
      .then((res) => {
        setJob(res.data);
        setState("open");
      })
      .catch((e) => setState(e.status === 404 ? "closed" : "error"));
  }, [slug]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    const errs = candidateErrors(candidate, job.limits, job.fields);
    setFieldErrors(errs);
    if (Object.keys(errs).length) return setError("Please correct the highlighted fields.");
    if (modeOf(job.fields, "resume") === "required" && !resume) return setError("Resume is required.");
    setSending(true);
    try {
      // Use the job's current slug (legacy title slugs are upgraded to JO-… on load).
      const res = await recruitmentService.publicApply(job.slug || slug, { ...candidate, answers, website: honeypot }, resume);
      setAppno(res?.data?.appno || null);
      setState("done");
    } catch (err) {
      const field = err?.field || err?.payload?.field;
      if (field) setFieldErrors((prev) => ({ ...prev, [field]: err.message }));
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  const message = {
    closed: "This job is not open for applications.",
    error: "Could not load this job. Please try again in a moment.",
  }[state];

  return (
    <main className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <Link href="/careers" className="inline-block mb-3 text-sm font-semibold text-indigo-600 hover:underline">← All jobs</Link>
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          {state === "loading" ? <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-slate-300" /></div> : null}

          {message ? (
            <div className="p-12 text-center">
              <Briefcase className="mx-auto text-slate-300 mb-3" size={32} />
              <p className="text-sm font-semibold text-slate-700">{message}</p>
            </div>
          ) : null}

          {state === "done" ? (
            <div className="p-12 text-center">
              <CheckCircle2 className="mx-auto text-emerald-500 mb-3" size={40} />
              <p className="text-lg font-bold text-slate-800">Application submitted</p>
              {appno ? (
                <div className="mt-5 mx-auto max-w-xs border-2 border-dashed border-indigo-200 bg-indigo-50 rounded-xl px-4 py-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-500">Your Application No.</p>
                  <p className="text-3xl font-black text-indigo-700 tabular-nums mt-1">#{appno}</p>
                  {job?.title ? <p className="text-xs text-slate-500 mt-1 truncate">{job.title}</p> : null}
                </div>
              ) : null}
              <p className="text-sm text-slate-500 mt-4">Thank you. Our HR team will contact you.</p>
              {appno ? (
                <p className="text-xs text-slate-400 mt-1">Please save this number (take a screenshot) and quote it when you contact HR.</p>
              ) : null}
            </div>
          ) : null}

          {state === "open" && job ? (
            <>
              <div className="p-6 border-b border-slate-100">
                {job.company ? <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">{job.company}</p> : null}
                <p className="mt-2 text-xs font-bold text-indigo-700">Job No. {job.slug}</p>
                <h1 className="text-2xl font-bold text-slate-800 mt-1">{job.title}</h1>
                <div className="mt-3"><JobFacts job={job} /></div>
                {job.qualification ? (
                  <p className="text-sm text-slate-600 mt-3"><span className="font-semibold text-slate-700">Qualification:</span> {job.qualification}</p>
                ) : null}
                {job.skills ? (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {job.skills.split(",").map((s) => s.trim()).filter(Boolean).map((s) => (
                      <span key={s} className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs">{s}</span>
                    ))}
                  </div>
                ) : null}
                {job.description ? <RichTextDisplay value={job.description} className="mt-4" /> : null}
                {job.files?.length ? (
                  <div className="flex flex-col items-start gap-1 mt-3">
                    {job.files.map((f) => (
                      <FilePreviewLink key={f.path} href={uploadUrl(f.path)} fileName={f.name} className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline text-left">
                        <FileText size={14} /> {f.name}
                      </FilePreviewLink>
                    ))}
                  </div>
                ) : null}
              </div>

              <form onSubmit={submit} className="p-6 space-y-6" noValidate>
                <h2 className="text-base font-bold text-slate-800">Apply for this job</h2>
                {/* Honeypot for bots — hidden from people and screen readers; must stay empty. */}
                <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
                <CandidateFields value={candidate} onChange={setCandidate} errors={fieldErrors} limits={job.limits} fields={job.fields} />
                <DynamicFields form={job.form} answers={answers} onChange={setAnswers} />
                {modeOf(job.fields, "resume") !== "hidden" ? (
                  <Field label="Resume" required={modeOf(job.fields, "resume") === "required"}>
                    <FilePickBox accept={RESUME_ACCEPT} title="Click to upload your resume" hint="PDF, DOC or DOCX · max 5 MB" selected={resume?.name} onPick={(files) => setResume(files[0])} />
                  </Field>
                ) : null}
                {error ? <p className="text-sm text-rose-600">{error}</p> : null}
                <button type="submit" disabled={sending} className="w-full h-11 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50">
                  {sending ? "Submitting..." : "Submit Application"}
                </button>
              </form>
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}
