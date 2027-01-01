"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Uploads from "./ops/Gallery";
import { fetchWithTimeout } from "@/lib/client/fetch-with-timeout";
import { useUnsavedWarning } from "@/lib/client/use-unsaved-warning";
import { isDraftId } from "@/lib/story-draft";
import InstagramImport from './InstagramImport';
import MediaAdditions from './MediaAdditions';
import ImageCleaner from './ImageCleaner';
type Photo = {
  id: number;
  url: string;
  caption: string;
  category: string;
  alt_text: string;
  published: boolean;
  folder_id: string | null;
  version: number;
  sort_order:number|null;
  removed_at: string | null;
  created_at?:string;
  media_type?:string;
};
const compareMedia=(a:Pick<Photo,'id'|'sort_order'>,b:Pick<Photo,'id'|'sort_order'>)=>a.sort_order===null?(b.sort_order===null?a.id-b.id:1):b.sort_order===null?-1:a.sort_order-b.sort_order||a.id-b.id;
type Folder = { id: string; name: string; version: number };
const validFolder = (row: Folder) =>
  row &&
  isDraftId(row.id) &&
  typeof row.name === "string" &&
  row.name.trim().length > 0 &&
  Number.isSafeInteger(row.version) &&
  row.version > 0;
type Draft = { caption: string; category: string; altText: string };
const valid = (row: Photo) =>
  row &&
  Number.isSafeInteger(row.id) && row.id>0 &&
  typeof row.url === "string" &&
  Number.isSafeInteger(row.version) &&
  row.version > 0 &&
  (row.sort_order===null||Number.isSafeInteger(row.sort_order)) &&
  typeof row.caption === "string" &&
  typeof row.category === "string" &&
  typeof row.alt_text === "string" &&
  typeof row.published === "boolean" &&
  (row.removed_at===null || typeof row.removed_at==="string") &&
  (row.folder_id===null || isDraftId(row.folder_id));
async function request(body?: unknown,params?:URLSearchParams) {
  const response = await fetchWithTimeout(
    "/api/admin/media-library"+(body?"":"?"+String(params)),
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
    20000,
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw Error(data.error || "not_confirmed");
  return data;
}
export default function MediaDesk() {
  const [rows, setRows] = useState<Photo[]>([]),
    [folders, setFolders] = useState<Folder[]>([]),
    [loading, setLoading] = useState(true),
    [verified, setVerified] = useState(false),
    [busy, setBusy] = useState(false),
    [owner, setOwner] = useState(false),
    [uploads, setUploads] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [query, setQuery] = useState(""),
    [searchDraft,setSearchDraft]=useState(""),
    [view, setView] = useState("all"),
    [folder, setFolder] = useState("all"),
    [name, setName] = useState(""),
    [renaming, setRenaming] = useState<Folder | null>(null),
    [destination, setDestination] = useState("");
  const [selected, setSelected] = useState<number[]>([]),
    [edit, setEdit] = useState<Photo | null>(null),
    [draft, setDraft] = useState<Draft>({
      caption: "",
      category: "",
      altText: "",
    });
  const pending = useRef(false),readGeneration=useRef(0),cursorRef=useRef<string|null>(null);
  const [after,setAfter]=useState<string|null>(null),[next,setNext]=useState<string|null>(null);
  const dirty =
    !!edit &&
    (edit.caption !== draft.caption ||
      edit.category !== draft.category ||
      edit.alt_text !== draft.altText);
  useUnsavedWarning(dirty || busy);
  const reload = useCallback(async (cursor:string|null=cursorRef.current) => {
    if(pending.current)return;
    const generation=++readGeneration.current;
    cursorRef.current=cursor;
    setLoading(true);
    setVerified(false);
    setNext(null);
    try {
      const params=new URLSearchParams({window:'1',view,folder,q:query});
      if(cursor!==null)params.set('after',cursor);
      const data = await request(undefined,params);
      if(generation!==readGeneration.current)return;
      if (
        !Array.isArray(data.rows) ||
        !data.rows.every(valid) ||
        !Array.isArray(data.folders) ||
        !data.folders.every(validFolder) || typeof data.canPublish !== 'boolean' || data.window!==1 || data.rows.length>40 || !(data.next===null||typeof data.next==='string'&&/^(n|-?\d{1,10}):[1-9]\d{0,9}$/.test(data.next)&&data.next!==cursor)
      )
        throw Error();
      if(data.rows.some((row:Photo,i:number)=>i>0&&compareMedia(data.rows[i-1],row)>=0))throw Error('invalid_media_order');
      if(cursor!==null&&data.rows.length){const [sort,id]=cursor.split(':');if(compareMedia({sort_order:sort==='n'?null:Number(sort),id:Number(id)},data.rows[0])>=0)throw Error('invalid_media_order');}
      if(new Set(data.rows.map((row:Photo)=>row.id)).size!==data.rows.length || (data.next!==null&&(data.rows.length!==40||data.next!==((data.rows[39].sort_order===null?'n':data.rows[39].sort_order)+':'+data.rows[39].id))))throw Error('invalid_media_window');
      setRows(data.rows);
      setFolders(data.folders);
      setOwner(data.canPublish === true);
      setAfter(cursor);setNext(data.next);
      setSelected(current=>current.filter(id=>data.rows.some((row:Photo)=>row.id===id)));
      setVerified(true);
      setError("");
    } catch {
      if(generation!==readGeneration.current)return;
      setOwner(false);
      setError(
        "The library could not be loaded. Existing photos and your entries are kept. Try again.",
      );
    } finally {
      if(generation===readGeneration.current)setLoading(false);
    }
  }, [query,view,folder]);
  useEffect(() => {
    cursorRef.current=null;setAfter(null);setNext(null);setSelected([]);void reload(null);
    return ()=>{readGeneration.current++};
  }, [reload]);
  function changeWindow(){if(busy||loading||dirty){setError('Save or close your photo edits before changing the media view.');return false;}setEdit(null);setSelected([]);return true;}
  async function mutate(input: Record<string, unknown>) {
    const data = await request(input),
      row = data.row;
    if (
      !row ||
      typeof row.version !== "number" ||
      (input.action !== "folder.create" &&
        (row.id !== input.id || row.version !== Number(input.version) + 1))
    )
      throw Error("not_confirmed");
    if (String(input.action).startsWith("photo.") && !valid(row))
      throw Error("not_confirmed");
    if (
      (input.action === "photo.save" &&
        (row.caption !== input.caption ||
          row.category !== input.category ||
          row.alt_text !== input.altText)) ||
      (input.action === "photo.publish" && !row.published) ||
      (input.action === "photo.unpublish" && row.published) ||
      (input.action === "photo.trash" && (!row.removed_at || row.published)) ||
      (input.action === "photo.restore" && (row.removed_at || row.published)) ||
      (input.action === "photo.move" && row.folder_id !== input.folderId)
    )
      throw Error("not_confirmed");
    if (
      String(input.action).startsWith("folder.") &&
      (!isDraftId(row.id) ||
        row.name !== String(input.name).trim().replace(/\s+/g, " ") ||
        (input.action === "folder.create" && row.version !== 1))
    )
      throw Error("not_confirmed");
    return row;
  }
  function failure(code: string) {
    return code === "folder_exists"
      ? "That folder name is already in use."
      : code === "metadata_or_version_changed"
        ? "Save caption, category and image description first. Refresh if another editor changed this photo."
        : code === "owner_review_required"
          ? "The owner must approve public changes."
          : "The change could not be confirmed. Your entries are kept. Check the current record before retrying.";
  }
  async function change(input: Record<string, unknown>) {
    if (pending.current || !verified || loading) return;
    const action=String(input.action);
    if(['photo.publish','photo.unpublish','photo.trash','photo.restore'].includes(action)&&!owner)return;
    if(action.startsWith('photo.')&&!rows.some(row=>row.id===input.id&&row.version===input.version&& (owner||!row.published))) {
      setError('This photo changed or is unavailable. Close the editor and review the current record. Your entries are kept.');return;
    }
    if(action==='photo.publish'&&!confirm('Publish only if documented permission covers this media and public use. Confirm that approval is already in place?'))return;
    if(dirty && !String(input.action).startsWith('folder.') && input.action!=='photo.save'){
      setError('Save or close your photo edits first. Your draft is kept.');return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    let confirmed=false;
    try {
      const row = await mutate(input);
      confirmed=true;
      if (String(input.action).startsWith("folder.")) {
        setFolders((current) => [
          row,
          ...current.filter((item) => item.id !== row.id),
        ]);
        setName("");
        setRenaming(null);
        setNotice("Folder saved. No photos were published.");
      } else {
        setRows((current) =>
          current.map((item) => (item.id === row.id ? row : item)),
        );
        setEdit(row);
        setDraft({
          caption: row.caption,
          category: row.category,
          altText: row.alt_text,
        });
        setNotice(
          input.action === "photo.publish"
            ? "Photo published."
            : input.action === "photo.trash"
              ? "Moved to removed photos. The file is kept."
              : input.action === "photo.restore"
                ? "Restored privately. Review before publishing."
                : "Photo saved.",
        );
      }
    } catch (error) {
      setVerified(false);
      setOwner(false);
      setError(failure(error instanceof Error ? error.message : ""));
    } finally {
      pending.current = false;
      setBusy(false);
      if(confirmed)void reload();
    }
  }
  async function bulk(action: string) {
    if (pending.current || !selected.length || !verified || loading) return;
    if(action!=='photo.move'&&!owner)return;
    if(action==='photo.publish'&&!confirm('Confirm documented permission covers every selected photo and public use?'))return;
    if(dirty&&edit&&selected.includes(edit.id)){setError('Save or close your current photo edits before changing selected photos. Your draft is kept.');return}
    if (
      action === "photo.trash" &&
      !confirm(
        `Move ${selected.length} photos to Removed? Files are kept for restoration.`,
      )
    )
      return;
    pending.current = true;
    setBusy(true);
    setError("");
    const failed: number[] = [];
    let completed = 0;
    for (const id of selected) {
      const photo = rows.find((item) => item.id === id);
      if (!photo || (!owner && photo.published)) {failed.push(id);continue;}
      try {
        const row = await mutate({
          action,
          id,
          version: photo.version,
          ...(action === "photo.move" ? { folderId: destination || null } : {}),
        });
        setRows((current) =>
          current.map((item) => (item.id === id ? row : item)),
        );
        setEdit((current) => (current?.id === id ? row : current));
        completed++;
      } catch {
        failed.push(id);
      }
    }
    setSelected(failed);
    setNotice(
      `${completed} photos updated.${failed.length ? " Unfinished photos remain selected." : ""}`,
    );
    if (failed.length){
      setVerified(false);setOwner(false);
      setError(
        "Some changes were not confirmed. Saved photos are kept. Refresh and review the selected records before retrying.",
      );}
    pending.current = false;
    setBusy(false);
    if(!failed.length)void reload();
  }
  // The server applies filters across the whole library in persistent
  // collection order. Never sort/filter only one page as if it were all media.
  const shown=rows;
  return (
    <div className="cr-media-desk">
      <div hidden={!verified} inert={!verified}><details className="cr-panel"><summary>Image metadata cleaner · up to 50 photos</summary><ImageCleaner/></details>
      <details className="cr-panel"><summary>Import from Instagram</summary><InstagramImport/></details></div>
      <section className="cr-panel">
        <div className="cr-toolbar">
          <div>
            <h2>Media library</h2>
            <p className="cr-muted">
              Upload privately. Choose what goes public.
            </p>
          </div>
          <button
            className="cr-primary"
            onClick={() => setUploads((value) => !value)}
            aria-expanded={uploads}
            disabled={!verified||loading}
          >
            Upload photos or video
          </button>
        </div>
        {error && (
          <p role="alert" className="cr-notice error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="cr-notice success">
            {notice}
          </p>
        )}
        {!verified&&<div className="cr-notice" role="status">{loading?'Loading saved media…':'Media records unavailable. Counts and actions are paused until a verified read succeeds.'}<button className="cr-secondary" disabled={busy||loading} onClick={()=>void reload()}>Retry media library</button></div>}
        <div hidden={!verified}><div className="cr-filter-row">
          <p className="cr-muted">Collection order · up to 40 records per page</p>
          <label className="cr-field">
            Find media
            <input
              type="search"
              value={searchDraft} maxLength={100}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Caption, school or description"
            />
          </label>
          <button className="cr-secondary" disabled={busy||loading||dirty} onClick={()=>{if(changeWindow()){setQuery(searchDraft.trim());if(searchDraft.trim()===query)void reload(null)}}}>Search media</button>
          <label className="cr-field">
            Show
            <select
              value={view}
              onChange={(event) => {
                if(changeWindow())setView(event.target.value);
              }}
            >
              <option value="all">All media</option>
              <option value="private">Private</option>
              <option value="published">Published</option>
              <option value="removed">Removed photos</option>
            </select>
          </label>
          <label className="cr-field">
            Folder
            <select
              value={folder}
              onChange={(event) => {
                if(changeWindow())setFolder(event.target.value);
              }}
            >
              <option value="all">All folders</option>
              <option value="none">Not in a folder</option>
              {folders.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <details className="cr-disclosure">
          <summary>Organise folders</summary>
          <label className="cr-field">
            {renaming ? "Rename folder" : "New folder name"}
            <input
              value={name}
              maxLength={80}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="cr-actions">
            <button
              className="cr-secondary"
              disabled={busy || !name.trim()}
              onClick={() =>
                void change(
                  renaming
                    ? {
                        action: "folder.rename",
                        id: renaming.id,
                        version: renaming.version,
                        name,
                      }
                    : { action: "folder.create", name },
                )
              }
            >
              Save folder
            </button>
            {renaming && (
              <button
                className="cr-text-link"
                onClick={() => {
                  setRenaming(null);
                  setName("");
                }}
              >
                Cancel rename
              </button>
            )}
            {folders.map((item) => (
              <button
                key={item.id}
                className="cr-text-link"
                disabled={busy}
                onClick={() => {
                  setRenaming(item);
                  setName(item.name);
                }}
              >
                Rename {item.name}
              </button>
            ))}
          </div>
        </details>
        <div className="cr-actions">
          <button
            className="cr-text-link"
            disabled={busy || loading}
            onClick={() => void reload()}
          >
            Refresh photos
          </button>
          <span className="cr-muted" role="status">
            {loading ? "Loading photos…" : verified?`${shown.length} photos on this page`:'Media records unavailable'}
          </span>
        </div></div>
      </section>
      <div hidden={!uploads||!verified} inert={!uploads||!verified}>
        <Uploads uploadsOnly onComplete={()=>void reload()} />
      </div>
      {verified&&edit && (
        <section className="cr-panel cr-photo-editor" aria-label="Photo editor">
          {edit.media_type==='video'?<video src={edit.url} controls preload="metadata" aria-label={draft.altText||edit.caption||'Video preview'}/>:edit.media_type==='youtube'?<p><a href={edit.url} target="_blank" rel="noopener noreferrer">Preview video on YouTube</a></p>:<img src={edit.url} alt={draft.altText || "Photo being edited"} />}
          <div>
            <div className="cr-toolbar">
              <h2>Edit photo</h2>
              <button
                className="cr-text-link"
                disabled={busy}
                onClick={() => {
                  if (!dirty || confirm("Close without saving photo changes?"))
                    setEdit(null);
                }}
              >
                Close photo
              </button>
            </div>
            <fieldset
              className="cr-fieldset"
              disabled={busy || !!edit.removed_at || (!owner && edit.published) || !rows.some(row=>row.id===edit.id&&row.version===edit.version)}
            >
              <label className="cr-field">
                Caption
                <input
                  value={draft.caption}
                  maxLength={300}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      caption: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="cr-field">
                Category / school
                <input
                  value={draft.category}
                  maxLength={120}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      category: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="cr-field">
                Image description
                <input
                  value={draft.altText}
                  maxLength={300}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      altText: event.target.value,
                    }))
                  }
                />
              </label>
              <p role="status" className="cr-muted">
                {dirty
                  ? "Unsaved photo changes."
                  : "Showing saved photo details."}
              </p>
              <div className="cr-actions">
                <button
                  className="cr-primary"
                  disabled={!dirty}
                  onClick={() =>
                    void change({
                      action: "photo.save",
                      id: edit.id,
                      version: edit.version,
                      ...draft,
                    })
                  }
                >
                  Save photo details
                </button>
                {owner && (
                  <button
                    className="cr-secondary"
                    disabled={
                      dirty ||
                      (!edit.published &&
                        (!edit.caption.trim() ||
                          !edit.category.trim() ||
                          !edit.alt_text.trim()))
                    }
                    onClick={() =>
                      void change({
                        action: edit.published
                          ? "photo.unpublish"
                          : "photo.publish",
                        id: edit.id,
                        version: edit.version,
                      })
                    }
                  >
                    {edit.published ? "Unpublish photo" : "Publish photo"}
                  </button>
                )}
              </div>
            </fieldset>
            {edit.removed_at && (
              <button
                className="cr-secondary"
                disabled={busy || !owner}
                onClick={() =>
                  void change({
                    action: "photo.restore",
                    id: edit.id,
                    version: edit.version,
                  })
                }
              >
                Restore privately
              </button>
            )}
          </div>
        </section>
      )}
      {verified&&!!selected.length && (
        <section className="cr-panel cr-selection" aria-label="Selected photos">
          <strong>{selected.length} selected</strong>
          <div className="cr-actions">
            <label className="cr-field">
              Move to folder
              <select
                value={destination}
                disabled={busy}
                onChange={(event) => setDestination(event.target.value)}
              >
                <option value="">Not in a folder</option>
                {folders.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="cr-secondary"
              disabled={busy || dirty || view === "removed"}
              onClick={() => void bulk("photo.move")}
            >
              Move selected
            </button>
            {owner && (
              <>
                <button
                  className="cr-secondary"
                  disabled={busy || dirty}
                  onClick={() =>
                    void bulk(
                      view === "removed" ? "photo.restore" : "photo.trash",
                    )
                  }
                >
                  {view === "removed"
                    ? "Restore selected privately"
                    : "Move selected to removed"}
                </button>
                {view !== "removed" && (
                  <button
                    className="cr-secondary"
                    disabled={busy || dirty}
                    onClick={() => void bulk("photo.publish")}
                  >
                    Publish selected
                  </button>
                )}
              </>
            )}
            <button
              className="cr-text-link"
              disabled={busy}
              onClick={() => setSelected([])}
            >
              Clear selection
            </button>
          </div>
        </section>
      )}
      <div hidden={!verified} inert={!verified} className="cr-record-grid cr-photo-grid">
        {verified&&shown.map((photo) => (
          <article key={photo.id} className="cr-photo-card">
            {photo.media_type==='video'?<video src={photo.url} controls preload="none" aria-label={photo.caption||'Video preview'} style={{width:'100%',aspectRatio:'16/9',objectFit:'contain'}}/>:photo.media_type==='youtube'?<p className="cr-card-body"><a href={photo.url} target="_blank" rel="noopener noreferrer">Preview on YouTube ↗</a></p>:<img src={photo.url} alt={photo.alt_text || ""} loading="lazy" />}
            <div className="cr-card-body">
              <label className="cr-check">
                <input
                  type="checkbox"
                  disabled={busy || (!owner && photo.published)}
                  checked={selected.includes(photo.id)}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked
                        ? [...current, photo.id]
                        : current.filter((id) => id !== photo.id),
                    )
                  }
                />
                Select {photo.caption || "photo " + photo.id}
              </label>
              <span className="cr-badge">
                {photo.removed_at
                  ? "Removed"
                  : photo.published
                    ? "Published"
                    : "Private"}
              </span>
              <p>{photo.caption || "Add a caption"}</p>
              {photo.media_type!=='youtube'&&<a className="cr-text-link" href={photo.url+'?download=1'} download>Download original</a>}
              <button
                className="cr-secondary"
                disabled={busy}
                onClick={() => {
                  if (dirty && !confirm("Close this photo without saving?"))
                    return;
                  setEdit(photo);
                  setDraft({
                    caption: photo.caption || "",
                    category: photo.category || "",
                    altText: photo.alt_text || "",
                  });
                  setNotice("");
                  setError("");
                }}
              >
                Edit media
              </button>
            </div>
          </article>
        ))}
      </div>
      {verified&&<section className="cr-panel" aria-label="Media pages"><p className="cr-muted">Select only from this page. Matching records may continue on the next page.</p><div className="cr-actions"><button className="cr-secondary" disabled={busy||loading||dirty||after===null} onClick={()=>{if(changeWindow())void reload(null)}}>First page</button><button className="cr-secondary" disabled={busy||loading||dirty||next===null} onClick={()=>{if(next&&changeWindow())void reload(next)}}>Next page</button></div></section>}
      {verified && !loading && !shown.length && (
        <div className="cr-panel cr-empty">
          <h3>No media in this view</h3>
          <p>Upload a file, add a video link or try another filter.</p>
        </div>
      )}
      <div hidden={!verified} inert={!verified}><MediaAdditions onComplete={()=>void reload()}/></div>
    </div>
  );
}
