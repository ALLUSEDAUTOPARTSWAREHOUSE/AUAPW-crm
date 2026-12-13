"use client"

import { useEffect, useState } from "react"

type Gender = "male" | "female"

// Browsers give voices no gender field, so match common voice names.
const MALE = /\b(male|david|mark|james|daniel|alex|fred|george|guy|ravi|hemant|rishi|google uk english male)\b/i
const FEMALE = /\b(female|zira|samantha|susan|karen|victoria|hazel|heera|veena|kalpana|google us english)\b/i

export function pickVoice(voices: SpeechSynthesisVoice[], gender: Gender) {
  const english = voices.filter(v => v.lang.toLowerCase().startsWith("en"))
  const pool = english.length ? english : voices
  const wanted = gender === "male" ? MALE : FEMALE
  const other = gender === "male" ? FEMALE : MALE
  return pool.find(v => wanted.test(v.name)) ?? pool.find(v => !other.test(v.name)) ?? null
}

export function ReadAloud({ text }: { text: string }) {
  const [supported, setSupported] = useState(false)
  const [gender, setGender] = useState<Gender>("male")
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return
    setSupported(true)
    try {
      const saved = window.localStorage.getItem("readAloudVoice")
      if (saved === "male" || saved === "female") setGender(saved)
    } catch {}
    return () => window.speechSynthesis.cancel()
  }, [])

  if (!supported) return null

  function choose(next: Gender) {
    setGender(next)
    try { window.localStorage.setItem("readAloudVoice", next) } catch {}
  }

  function toggle() {
    const synth = window.speechSynthesis
    if (speaking) { synth.cancel(); setSpeaking(false); return }
    const utterance = new SpeechSynthesisUtterance(text)
    const voice = pickVoice(synth.getVoices(), gender)
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang }
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    setSpeaking(true)
    synth.speak(utterance)
  }

  return (
    <div className="flex items-center gap-2 text-sm">
      <button type="button" onClick={toggle} className="rounded-md border border-border px-3 py-1 hover:bg-muted">
        {speaking ? "Stop" : "Read aloud"}
      </button>
      <label className="flex items-center gap-1 text-muted-foreground">
        Voice
        <select value={gender} onChange={e => choose(e.target.value as Gender)} className="rounded-md border border-border bg-background px-2 py-1 text-foreground">
          <option value="male">Man</option>
          <option value="female">Woman</option>
        </select>
      </label>
    </div>
  )
}
