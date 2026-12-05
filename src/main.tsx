import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Archive, ArrowDownToLine, ArrowUpRight, Bookmark, Camera, ChevronRight, Compass, Ellipsis, ImagePlus, Link2, Menu, Mic, Moon, Plus, Search, Settings, Shuffle, SquarePen, Sun, Video, X, House, Aperture, CalendarDays } from 'lucide-react'
import { cloud, configured, list, mediaUrl, readDraft, remove, safeUrl, save, writeDraft, exportArchive, importArchive, receiveShare, type Draft, type Media, type Post } from './store'
import type { Session } from '@supabase/supabase-js'
import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-600.css'
import '@fontsource/dm-sans/latin-700.css'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './style.css'

const navigation = [{name:'Timeline', icon:House}, {name:'Rediscover', icon:Compass}, {name:'Archive', icon:Archive}, {name:'Bookmarks', icon:Bookmark}, {name:'Settings', icon:Settings}] as const
type Page = typeof navigation[number]['name']
const blank: Draft = { text:'', tags:[], media:[] }
const dateLabel = (date: string) => new Date(date).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'})
const errorText = (error: unknown) => typeof error === 'object' && error && 'message' in error ? String(error.message) : String(error)

function Attachment({item, zoom}: {item: Media; zoom?: (src: string, name: string) => void}) {
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    let resolved = ''
    void mediaUrl(item).then(value => { resolved = value ?? ''; if (active) setSrc(resolved); else if (resolved.startsWith('blob:')) URL.revokeObjectURL(resolved) }, () => { if (active) setFailed(true) })
    return () => { active = false; if (resolved.startsWith('blob:')) URL.revokeObjectURL(resolved) }
  }, [item])
  if (failed) return <p role="alert">Could not load {item.name}.</p>
  if (!src) return null
  if (item.kind === 'image') return zoom ? <button className="image-button" aria-label={'Enlarge ' + item.name} onClick={() => zoom(src, item.name)}><img src={src} alt={item.name} loading="lazy"/></button> : <img src={src} alt={item.name} loading="lazy"/>
  if (item.kind === 'audio') return <audio src={src} controls preload="none" aria-label={item.name}/>
  if (item.kind === 'video') return <video src={src} controls playsInline preload="none" aria-label={item.name}/>
  return <a className="link-card" href={src} target="_blank" rel="noreferrer"><Link2 size={17}/><span>{item.name}<small>{new URL(src).hostname}</small></span><ArrowUpRight size={16}/></a>
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(Boolean(cloud))
  const [page, setPage] = useState<Page>('Timeline')
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [year, setYear] = useState('')
  const [day, setDay] = useState('')
  const [tag, setTag] = useState('')
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0,7))
  const [filterMonth, setFilterMonth] = useState(false)
  const [archiveView, setArchiveView] = useState('Calendar')
  const [visible, setVisible] = useState(10)
  const moreEntries = useRef<HTMLButtonElement>(null)
  const [random, setRandom] = useState<string[]>([])
  const seen = useRef(new Set<string>())
  const positions = useRef<Partial<Record<Page, number>>>({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [draft, setDraft] = useState<Draft>(blank)
  const [draftReady, setDraftReady] = useState(false)
  const [composing, setComposing] = useState(false)
  const [editing, setEditing] = useState<Post>()
  const [zoom, setZoom] = useState<{src:string;name:string}>()
  const [menu, setMenu] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Post>()
  const [dark, setDark] = useState(() => localStorage.getItem('folio-theme') === 'dark')
  const [profileName, setProfileName] = useState(() => localStorage.getItem('folio-name') ?? '')
  const [online, setOnline] = useState(navigator.onLine)
  const [recording, setRecording] = useState(-1)
  const recorder = useRef<MediaRecorder | null>(null)
  const recordPending = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkValue, setLinkValue] = useState('')
  const [mobileMenu, setMobileMenu] = useState(false)
  const owner = session?.user.id ?? 'demo'
  const displayName = profileName.trim() || 'You'
  const initials = displayName.split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase()
  const [readyOwner, setReadyOwner] = useState('')
  const enabled = !configured || Boolean(session)

  useEffect(() => {
    if (!cloud) return
    const {data} = cloud.auth.onAuthStateChange((_event, next) => { setSession(next); setAuthLoading(false) })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!enabled) { setPosts([]); setDraft(blank); setDraftReady(false); setReadyOwner(''); return }
    let active = true
    setLoading(true); setDraftReady(false); setReadyOwner('')
    void list().then(data => { if (active) setPosts(data) }, reason => { if (active) setError(errorText(reason)) }).finally(() => { if (active) setLoading(false) })
    void readDraft(owner).then(async data => {
      if (!active) return
      const shared = new URLSearchParams(location.search).get('shared')
      if (shared === '1') {
        data = await receiveShare(data ?? blank)
        if (!active) return
        setComposing(true)
      } else if (shared === 'error') setError('Could not open shared content.')
      if (shared) history.replaceState(null, '', location.pathname)
      setDraft(data ?? blank); setReadyOwner(owner); setDraftReady(true)
    }).catch(reason => { if (active) setError(errorText(reason)) })
    return () => { active = false }
  }, [enabled, owner])
  useEffect(() => { if (draftReady && readyOwner === owner && !editing && enabled) void writeDraft(owner, draft).catch(reason => setError(errorText(reason))) }, [draft, draftReady, readyOwner, owner, editing, enabled])
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('folio-theme', dark ? 'dark' : 'light') }, [dark])
  useEffect(() => {
    const status = () => setOnline(navigator.onLine)
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setZoom(undefined); setMenu(''); setMobileMenu(false); setPendingDelete(undefined) }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); search.current?.focus() }
    }
    window.addEventListener('online', status); window.addEventListener('offline', status); window.addEventListener('keydown', keys)
    return () => { window.removeEventListener('online', status); window.removeEventListener('offline', status); window.removeEventListener('keydown', keys) }
  }, [])
  useEffect(() => {
    if (recording < 0) return
    const timer = setInterval(() => setRecording(seconds => seconds + 1), 1000)
    return () => clearInterval(timer)
  }, [recording < 0])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3500)
    return () => clearTimeout(timer)
  }, [notice])
  const eligible = useMemo(() => posts.filter(post => {
    const searchable = [post.text, post.date, dateLabel(post.date), ...post.tags, ...post.media.flatMap(item => [item.kind,item.name,item.url ?? ''])].join(' ').toLowerCase()
    return query.toLowerCase().trim().split(/\s+/).every(word => searchable.includes(word)) &&
      (filter === 'all' || (filter === 'text' ? !post.media.length : post.media.some(item => item.kind === filter))) &&
      (!year || post.date.startsWith(year)) && (!tag || post.tags.includes(tag)) &&
      (page !== 'Archive' || (day ? post.date.startsWith(day) : !filterMonth || archiveView !== 'Calendar' || post.date.startsWith(month)))
  }), [posts, query, filter, year, tag, day, page, filterMonth, archiveView, month])
  function shuffle(pool = eligible) {
    const remaining = pool.filter(post => !seen.current.has(post.id))
    for (let index = remaining.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1))
      ;[remaining[index], remaining[other]] = [remaining[other], remaining[index]]
    }
    const ids = remaining.slice(0, 6).map(post => post.id)
    ids.forEach(id => seen.current.add(id))
    setRandom(ids)
  }
  useEffect(() => { if (page === 'Rediscover' && eligible.length && !random.length && !seen.current.size) shuffle(eligible) }, [page, eligible, random.length])
  const today = new Date()
  const anniversary = posts.filter(post => {
    const date = new Date(post.date)
    return date.getFullYear() < today.getFullYear() && date.getDate() === today.getDate() && date.getMonth() === today.getMonth()
  })
  const showing = page === 'Rediscover' ? random.flatMap(id => eligible.filter(post => post.id === id)) :
    page === 'Bookmarks' ? eligible.filter(post => post.bookmarked) : page === 'Archive' && archiveView === 'On this day' ? eligible.filter(post => anniversary.includes(post)) :
    page === 'Archive' && archiveView === 'Gallery' ? eligible.filter(post => post.media.length) : eligible
  useEffect(() => {
    const button = moreEntries.current
    if (!button || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { observer.disconnect(); setVisible(count => count + 10) }
    }, {rootMargin:'200px'})
    observer.observe(button)
    return () => observer.disconnect()
  }, [visible, showing.length, page, loading])
  function navigate(next: Page) {
    if (next === page) return
    positions.current[page] = window.scrollY
    setPage(next); setFilter('all'); setYear(''); setDay(''); setTag(''); setQuery(''); setFilterMonth(false); setVisible(10); setMobileMenu(false)
    requestAnimationFrame(() => window.scrollTo(0, positions.current[next] ?? 0))
  }
  function attach(files: FileList | File[]) {
    const additions: Media[] = []
    for (const file of Array.from(files)) {
      const kind = file.type.split('/')[0]
      if (!['image', 'audio', 'video'].includes(kind) || !file.size || file.size > 50 * 1024 * 1024) { setError('Choose a supported image, audio or video file up to 50 MB.'); continue }
      additions.push({id:crypto.randomUUID(), kind:kind as Media['kind'], name:file.name, blob:file})
    }
    if (additions.length) { setDraft(current => ({...current, media:[...current.media, ...additions]})); setComposing(true) }
  }
  async function record() {
    if (recorder.current?.state === 'recording') { recorder.current.stop(); return }
    if (recordPending.current) return
    let stream: MediaStream | undefined
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Microphone recording is unavailable in this browser. You can upload an audio file instead.')
      recordPending.current = true
      stream = await navigator.mediaDevices.getUserMedia({audio:true})
      const activeStream = stream
      const active = new MediaRecorder(activeStream); recorder.current = active
      const chunks: Blob[] = []
      active.ondataavailable = event => chunks.push(event.data)
      active.onstop = () => {
        activeStream.getTracks().forEach(track => track.stop())
        setRecording(-1)
        if (!chunks.some(chunk => chunk.size)) return
        const mime = active.mimeType || chunks[0].type
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'
        attach([new File(chunks, 'Voice recording.' + ext, {type:mime})])
      }
      active.onerror = () => { activeStream.getTracks().forEach(track => track.stop()); setRecording(-1); setError('Recording stopped unexpectedly.') }
      active.start(); setRecording(0); setComposing(true)
    } catch (reason) { stream?.getTracks().forEach(track => track.stop()); setError('Could not start recording. ' + errorText(reason)) }
    finally { recordPending.current = false }
  }
  function capture() { navigate('Timeline'); setQuery(''); setComposing(true); requestAnimationFrame(() => document.getElementById('composer-text')?.focus()) }
  async function publish() {
    if (busy || recording >= 0 || (!draft.text.trim() && !draft.media.length)) return
    setBusy(true); setError('')
    try {
      await save({ ...draft, tags:[...new Set(draft.tags.map(value => value.trim()).filter(Boolean))], text:draft.text.trim(), id:editing?.id ?? crypto.randomUUID(), date:editing?.date ?? new Date().toISOString(), bookmarked:editing?.bookmarked ?? false }, owner, editing, (complete,total) => setProgress('Uploading attachments: ' + complete + ' / ' + total))
      setDraft(editing ? await readDraft(owner) ?? blank : blank); setEditing(undefined); setComposing(false); setNotice(editing ? 'Entry updated' : 'Entry added to your timeline')
    } catch (reason) { setError(errorText(reason)) }
    finally { try { setPosts(await list()) } catch (reason) { setError(errorText(reason)) } setBusy(false); setProgress('') }
  }
  async function mutate(action: () => Promise<void>, message: string) {
    if (busy) return
    setBusy(true); setError('')
    try { await action(); setNotice(message) } catch (reason) { setError(errorText(reason)) }
    finally { try { setPosts(await list()) } catch (reason) { setError(errorText(reason)) } setBusy(false); setMenu('') }
  }
  function edit(post: Post) {
    setEditing(post); setDraft({text:post.text, tags:post.tags, media:post.media}); setMenu(''); capture()
  }
  function addLink() {
    const url = safeUrl(linkValue.trim())
    if (!url) { setError('Enter a full link beginning with https:// or http://.'); return }
    setDraft(current => ({...current, media:[...current.media,{id:crypto.randomUUID(), kind:'link', name:url, url}]})); setLinkValue(''); setLinkOpen(false)
  }
  if (authLoading) return <main className="gate">Loading Folio…</main>
  if (!enabled) return <main className="gate"><div className="gate-box"><Aperture size={32}/><h1>Folio</h1><p>Small pieces of a life in progress.</p>{cloud ? <form onSubmit={async event => {
    event.preventDefault(); const form = new FormData(event.currentTarget)
    const {error: failure} = await cloud!.auth.signInWithPassword({email:String(form.get('email')), password:String(form.get('password'))})
    setError(failure?.message ?? '')
  }}><label>Email<input name="email" type="email" required autoComplete="username"/></label><label>Password<input name="password" type="password" required autoComplete="current-password"/></label><button className="primary">Sign in</button></form> : <p role="alert">Set both Supabase environment variables to enable production mode.</p>}{error && <p role="alert">{error}</p>}</div></main>
  async function restore(file: File) {
    setBusy(true); setError(''); setProgress('Reading archive…')
    try {
      await importArchive(file, owner, (done, total) => setProgress('Restoring entries: ' + done + ' / ' + total))
      setNotice('Archive restored')
    } catch (reason) { setError(errorText(reason)) }
    finally {
      setProgress('')
      try { setPosts(await list()) } catch (reason) { setError(errorText(reason)) }
      setBusy(false)
    }
  }
  const title = query ? 'Search results' : page === 'Timeline' ? 'Your timeline' : page
  const byMonth = new Date(month + '-01T12:00:00')
  const monthLength = new Date(byMonth.getFullYear(), byMonth.getMonth() + 1, 0).getDate()
  return <div className="shell">
    <aside className={'sidebar ' + (mobileMenu ? 'open' : '')}>
      <button className="brand" onClick={() => navigate('Timeline')}><span><Aperture size={23}/></span>Folio<span className="brand-dot">.</span></button>
      <p className="nav-label">WORKSPACE</p>
      <nav aria-label="Main navigation">{navigation.map(({name,icon:Icon}) => <button key={name} className={page === name ? 'nav active' : 'nav'} onClick={() => navigate(name)} aria-current={page === name ? 'page' : undefined}><Icon size={19}/>{name}</button>)}</nav>
      <button className="primary new" onClick={capture}><Plus size={19}/> New entry</button>
      <div className="sidebar-bottom"><button className="theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={17}/> : <Moon size={17}/>} {dark ? 'Light mode' : 'Dark mode'}</button><button className="profile" onClick={() => navigate('Settings')}><span className="avatar">{initials}</span><span><strong>{displayName}</strong><small>{configured ? session?.user.email : 'Personal archive'}</small></span><ChevronRight size={15}/></button></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="crumb"><button className="mobile-toggle icon" aria-label="Toggle menu" onClick={() => setMobileMenu(!mobileMenu)}><Menu size={20}/></button><span>My archive</span><ChevronRight size={14}/><strong>{page}</strong></div><label className="search"><Search size={17}/><input ref={search} aria-label="Search archive" placeholder="Search your archive…" value={query} onChange={event => {setQuery(event.target.value); setVisible(10); if (page !== 'Timeline') { setPage('Timeline'); setFilter('all'); setYear(''); setTag(''); setDay('') }}}/>{query ? <button className="icon" aria-label="Clear search" onClick={() => setQuery('')}><X size={15}/></button> : <kbd>⌘ K</kbd>}</label></header>
      <div className="content">
        <main className="feed">
          <div className="intro"><h1>{title}</h1><p>{page === 'Timeline' ? 'Small pieces of a life in progress.' : page === 'Rediscover' ? 'A second look at things you once saved.' : page === 'Archive' ? 'Browse the moments you’ve kept.' : page === 'Bookmarks' ? 'Entries you’ve saved to revisit.' : 'Manage your archive and preferences.'}</p></div>
          {!configured && <p className="mobile-demo">Demo mode · Stored on this device</p>}
          {!online && <div className="feedback">Offline. Drafts stay on this device.</div>}
          {error && <div className="feedback error" role="alert">{error}<button className="icon" aria-label="Dismiss error" onClick={() => setError('')}><X size={16}/></button></div>}
          {page === 'Timeline' && !query && <section className="composer" aria-label="New entry">
            <div className="compose-top"><span className="avatar">A</span><textarea id="composer-text" aria-label="Entry text" placeholder="What’s worth remembering today?" value={draft.text} onFocus={() => setComposing(true)} onChange={event => setDraft({...draft,text:event.target.value})} rows={composing ? 3 : 2}/></div>
            {draft.media.length > 0 && <div className="draft-media">{draft.media.map(item => <div key={item.id}><Attachment item={item}/><button className="icon" aria-label={'Remove ' + item.name} onClick={() => setDraft({...draft,media:draft.media.filter(media => media.id !== item.id)})}><X size={15}/></button></div>)}</div>}
            {composing && <label className="tags-input">Tags <input value={draft.tags.join(',')} placeholder="Separate tags with commas" onChange={event => setDraft({...draft,tags:event.target.value.split(',')})}/></label>}
            {linkOpen && <form className="link-input" onSubmit={event => {event.preventDefault(); addLink()}}><input aria-label="Link URL" placeholder="https://…" value={linkValue} onChange={event => setLinkValue(event.target.value)} autoFocus/><button type="submit" className="secondary">Add link</button></form>}
            {progress && <p role="status" className="feedback">{progress}</p>}
            <div className="compose-actions"><div className="tools">
              <button className="icon" aria-label="Upload media" title="Upload media" onClick={() => fileInput.current?.click()}><ImagePlus size={19}/></button>
              <button className="icon camera-action" aria-label="Take photo" title="Take photo" onClick={() => cameraInput.current?.click()}><Camera size={19}/></button>
              <button className="icon" aria-label={recording >= 0 ? 'Stop recording' : 'Record audio'} title="Record audio" onClick={() => void record()}><Mic size={19}/></button>
              <button className="icon" aria-label="Capture video" title="Capture video" onClick={() => videoInput.current?.click()}><Video size={19}/></button>
              <button className="icon" aria-label="Attach link" title="Attach link" onClick={() => {setLinkOpen(!linkOpen); setComposing(true)}}><Link2 size={19}/></button>
              {recording >= 0 && <span className="record-time" role="status">{Math.floor(recording / 60)}:{String(recording % 60).padStart(2,'0')}</span>}
            </div>
            {editing && <button className="secondary" onClick={async () => {setDraft(await readDraft(owner) ?? blank); setEditing(undefined)}}>Cancel</button>}
            <button className="primary save" disabled={busy || !draftReady || recording >= 0 || (configured && !online) || (!draft.text.trim() && !draft.media.length)} onClick={() => void publish()}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add entry'} <ArrowUpRight size={16}/></button></div>
            <input hidden ref={fileInput} type="file" accept="image/*,audio/*,video/*" multiple onChange={event => {if (event.target.files) attach(event.target.files); event.target.value = ''}}/>
            <input hidden ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={event => {if (event.target.files) attach(event.target.files); event.target.value = ''}}/>
            <input hidden ref={videoInput} type="file" accept="video/*" capture="environment" onChange={event => {if (event.target.files) attach(event.target.files); event.target.value = ''}}/>
          </section>}
          {page === 'Settings' && !query ? <section className="settings-card"><h2>Profile</h2><label className="name-field">Display name<input autoComplete="name" maxLength={80} placeholder="Enter your name" value={profileName} onChange={event => {setProfileName(event.target.value); localStorage.setItem('folio-name', event.target.value)}}/></label><p>Shown on your profile and entries. Saved in this browser.</p><h2>Preferences</h2><button className="secondary" onClick={() => setDark(!dark)}>{dark ? 'Use light theme' : 'Use dark theme'}</button><h2>Data and privacy</h2><p>{configured ? 'Signed in to your private Supabase archive.' : 'Demo mode stores entries and media in this browser.'}</p><button className="primary" disabled={busy} onClick={async () => {setBusy(true); try {await exportArchive(posts); setNotice('Archive exported')} catch (reason) {setError(errorText(reason))} finally {setBusy(false)}}}><ArrowDownToLine size={17}/> Export archive</button><label className="import-label">Restore from ZIP <input type="file" accept=".zip,application/zip" disabled={busy || (configured && !online)} onChange={event => {const file = event.target.files?.[0]; if (file) void restore(file); event.target.value = ''}}/></label>{progress && <p role="status">{progress}</p>}{cloud && <button className="secondary" onClick={() => void cloud?.auth.signOut()}>Sign out</button>}</section> : <>
            {page === 'Archive' && <section className="archive-tools"><div className="tabs">{['Calendar','Gallery','On this day'].map(label => <button className={archiveView === label ? 'selected' : ''} key={label} onClick={() => {setArchiveView(label);setDay('')}}>{label}</button>)}</div>{archiveView === 'Calendar' && <><div className="calendar-controls"><label>Month <input aria-label="Calendar month" type="month" value={month} onChange={event => {if(event.target.value) {setMonth(event.target.value); setFilterMonth(true); setDay('')}}}/></label><label>Jump to date <input type="date" value={day} onChange={event => {setDay(event.target.value); if (event.target.value) setMonth(event.target.value.slice(0,7))}}/></label></div><div className="calendar">{['Su','Mo','Tu','We','Th','Fr','Sa'].map(label => <small key={label}>{label}</small>)}{Array.from({length:byMonth.getDay()}, (_,index) => <span key={'blank'+index}/>)}{Array.from({length:monthLength}, (_,index) => {const date = month+'-'+String(index+1).padStart(2,'0'); return <button key={date} aria-label={date} className={date === day ? 'selected' : ''} onClick={() => setDay(day === date ? '' : date)}>{index+1}{posts.some(post => post.date.startsWith(date)) && <i/>}</button>})}</div></>}</section>}
            <div className="feed-tools"><div className="tabs" aria-label="Media filters">{[['all','All entries'],['text','Notes'],['image','Photos'],['audio','Audio'],['video','Video'],['link','Links']].map(([value,label]) => <button key={value} className={filter === value ? 'selected' : ''} aria-pressed={filter === value} onClick={() => {setFilter(value);setVisible(10)}}>{label}</button>)}</div>{page === 'Rediscover' && <button className="secondary" onClick={() => shuffle()}><Shuffle size={15}/> Reshuffle</button>}</div>
            {(page === 'Archive' || page === 'Rediscover' || query) && <div className="filter-row"><label>Year <select value={year} onChange={event => setYear(event.target.value)}><option value="">All years</option>{[...new Set(posts.map(post => post.date.slice(0,4)))].map(value => <option key={value}>{value}</option>)}</select></label><label>Tag <select value={tag} onChange={event => setTag(event.target.value)}><option value="">All tags</option>{[...new Set(posts.flatMap(post => post.tags))].map(value => <option key={value}>{value}</option>)}</select></label>{(day || filterMonth) && page === 'Archive' && archiveView === 'Calendar' && <button className="secondary" onClick={() => {setDay('');setFilterMonth(false)}}>Clear date</button>}</div>}
            {loading ? <p role="status" className="empty">Loading entries…</p> : !showing.length ? <p className="empty">{page === 'Rediscover' ? 'No unseen entries match these filters. Try reshuffling or changing the filters.' : 'No entries here yet.'}</p> :
              showing.slice(0,visible).map((post,index) => <div key={post.id}>{page === 'Timeline' && !query && (index === 0 || post.date.slice(0,7) !== showing[index-1].date.slice(0,7)) && <div className="month-heading">{new Date(post.date).toLocaleDateString('en-US',{month:'long',year:'numeric'})}</div>}<article className="post"><header className="post-head"><span className="avatar">{initials}</span><div><strong>{displayName}</strong><time dateTime={post.date}>{dateLabel(post.date)} · {new Date(post.date).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}</time></div><div className="post-menu"><button className="icon" aria-label="Entry options" aria-expanded={menu === post.id} onClick={() => setMenu(menu === post.id ? '' : post.id)}><Ellipsis size={21}/></button>{menu === post.id && <div className="dropdown"><button onClick={() => edit(post)}><SquarePen size={15}/> Edit entry</button><button onClick={() => {setPendingDelete(post);setMenu('')}}>Delete entry</button></div>}</div></header>{post.text && <p className="post-copy">{post.text}</p>}{post.media.length > 0 && <div className={'media ' + (post.media.length > 1 ? 'multiple' : '')}>{post.media.map(item => <Attachment key={item.id} item={item} zoom={(src,name) => setZoom({src,name})}/>)}</div>}<footer className="post-footer"><div>{post.tags.map(value => <button className="tag" key={value} onClick={() => setQuery(value)}>#{value}</button>)}</div><button className={'icon ' + (post.bookmarked ? 'bookmarked' : '')} aria-label={post.bookmarked ? 'Remove bookmark' : 'Bookmark entry'} aria-pressed={post.bookmarked} disabled={busy} onClick={() => void mutate(() => save({...post,bookmarked:!post.bookmarked},owner,post), post.bookmarked ? 'Bookmark removed' : 'Entry bookmarked')}><Bookmark size={18} fill={post.bookmarked ? 'currentColor' : 'none'}/></button></footer></article></div>)}
            {visible < showing.length && <button ref={moreEntries} className="secondary load-more" onClick={() => setVisible(visible+10)}>Load more entries</button>}
          </>}
        </main>
        <aside className="context">
          <section className="quote"><span className="quote-icon"><Aperture size={23}/></span><h2>Life, in pieces.</h2><p>A quiet place for the things you want to keep.</p></section>
          <section className="side-section"><div className="side-title"><CalendarDays size={18}/><h2>On this day</h2></div><p>{anniversary.length ? anniversary[0].text || 'A memory from your archive.' : 'Memories from this date in previous years will appear here.'}</p><button onClick={() => {navigate('Archive');setArchiveView('On this day')}}>Explore memories <ArrowUpRight size={14}/></button></section>
          <section className="side-section tags"><h2>Recent tags</h2><div>{[...new Set(posts.flatMap(post => post.tags))].slice(0,6).map(value => <button key={value} className="tag" onClick={() => setQuery(value)}>#{value}</button>)}</div></section>
          {!configured && <div className="demo"><span/> Demo mode <small>Stored on this device</small></div>}
        </aside>
      </div>
    </div>
    <nav className="bottom" aria-label="Mobile navigation">{navigation.filter(item => item.name !== 'Bookmarks').map(({name,icon:Icon}, index) => <div key={name}>{index === 2 && <button className="mobile-capture" onClick={capture}><Plus size={21}/>Capture</button>}<button className={page === name ? 'active' : ''} onClick={() => navigate(name)}><Icon size={20}/>{name === 'Timeline' ? 'Home' : name}</button></div>)}</nav>
    {notice && <div className="toast" role="status">{notice}</div>}
    {zoom && <div className="overlay" role="dialog" aria-modal="true" aria-label={zoom.name} onClick={() => setZoom(undefined)}><button autoFocus className="icon close" aria-label="Close image"><X/></button><img src={zoom.src} alt={zoom.name}/></div>}
    {pendingDelete && <div className="overlay" role="dialog" aria-modal="true" aria-label="Delete entry"><div className="confirmation"><h2>Delete this entry?</h2><p>This removes the entry and its attachments.</p><button autoFocus className="secondary" onClick={() => setPendingDelete(undefined)}>Cancel</button><button className="primary" onClick={() => {const post = pendingDelete; setPendingDelete(undefined); void mutate(() => remove(post), 'Entry deleted')}}>Delete entry</button></div></div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(console.error)
