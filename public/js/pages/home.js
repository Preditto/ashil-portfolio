import DOMPurify from 'https://cdn.jsdelivr.net/npm/dompurify@3.2.6/+esm';
import { ADMIN_USER_ID, STORAGE_BUCKET } from '../backend/config.js';
import { supabase, configured } from '../backend/supabase.js';

const $ = (id) => document.getElementById(id);
const SECTION = document.body.dataset.section || 'home';
const state = { user: null, posts: [], editingId: null, draggedImage: null };

const loginDialog = $('login-dialog');
if (location.hash === '#login') setTimeout(() => loginDialog?.showModal(), 0);

function setMessage(id, message, error = false) {
  const el = $(id); el.textContent = message; el.style.color = error ? '#a13d32' : '';
}
function showSetupNotice() {
  $('posts-list').innerHTML = `<div class="empty-state"><span class="empty-mark">✳</span><h3>Your space is ready for setup.</h3><p>Add your Supabase project details to js/backend/config.js, then run the supplied schema.sql.</p></div>`;
}
function setAdminUI(user) {
  // Only the configured admin account gets editor controls. RLS remains the real security boundary.
  const adminUser = user?.id === ADMIN_USER_ID ? user : null;
  state.user = adminUser;
  $('admin-toolbar').classList.toggle('hidden', !adminUser);
  $('login-open').classList.toggle('hidden', !!adminUser);
  $('logout-button').classList.toggle('hidden', !user);
  $('account-status').textContent = adminUser ? 'Signed in as admin' : (user ? 'Signed in' : '');
}
function formatDate(date) {
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(date));
}
function safeHtml(html) { return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } }); }

async function loadPosts() {
  if (!supabase) { showSetupNotice(); return; }
  const query = supabase.from('posts').select('*').order('created_at', { ascending: false });
  const { data, error } = await query;
  if (error) { $('posts-list').innerHTML = `<div class="empty-state"><h3>Couldn't load posts.</h3><p>${escapeText(error.message)}</p></div>`; return; }
  state.posts = (data || []).filter(post => (post.content?.section || 'home') === SECTION); renderPosts();
}
function escapeText(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function renderPosts() {
  // Home intentionally has no visible section heading/count. Keep the counter optional
  // so its absence never prevents the posts themselves from rendering.
  const postCount = $('post-count');
  if (postCount) {
    postCount.textContent = `${state.posts.length} ${state.posts.length === 1 ? 'entry' : 'entries'}`;
  }
  if (!state.posts.length) {
    $('posts-list').innerHTML = `<div class="empty-state"><span class="empty-mark">✳</span><h3>Nothing here yet.</h3><p>${state.user ? 'Start with a new post using the button above.' : 'New writing will show up here.'}</p></div>`;
    return;
  }
  $('posts-list').innerHTML = state.posts.map(post => `
    <article class="post-card" data-post-id="${post.id}">
      <div>${state.user && post.status !== 'published' ? '<div class="post-date">DRAFT</div>' : ''}
      <h3>${escapeText(post.title)}</h3>${post.excerpt ? `<p class="post-excerpt">${escapeText(post.excerpt)}</p>` : ''}</div>
      ${state.user ? `<div class="post-admin-actions"><button class="tiny-button" data-action="edit" data-id="${post.id}">Edit</button><button class="tiny-button" data-action="delete" data-id="${post.id}">Delete</button></div>` : ''}
      <div class="post-body${SECTION !== 'home' ? ' post-body-collapsed' : ''}">${safeHtml(post.content?.html || '')}</div>
      ${SECTION !== 'home' ? `<button class="post-expand-button" type="button" data-action="toggle-content" aria-expanded="false">Show more <span aria-hidden="true">↓</span></button>` : ''}
    </article>`).join('');
}

function openEditor(post = null) {
  state.editingId = post?.id || null;
  $('editor-heading').textContent = post ? 'Edit your post' : 'Create something';
  $('post-title').value = post?.title || '';
  $('post-excerpt').value = post?.excerpt || '';
  selectImage(null);
  savedEditorRange = null;
  $('custom-image-width').value = '';
  $('post-content').innerHTML = safeHtml(post?.content?.html || '');
  editor.querySelectorAll('img').forEach(img => {
    img.draggable = false;
    if (!img.style.width) img.style.width = '300px';
    if (!img.style.float) img.style.float = 'left';
    if (!img.style.margin) img.style.margin = '8px 16px 10px 0';
    img.style.maxWidth = '100%';
    img.style.height = 'auto';
  });
  $('post-published').checked = post ? post.status === 'published' : true;
  $('save-post').textContent = post ? 'Save changes' : 'Publish post';
  setMessage('editor-message', '');
  $('editor-panel').classList.remove('hidden');
  $('editor-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('post-title').focus();
}
function closeEditor() { $('editor-panel').classList.add('hidden'); state.editingId = null; selectImage(null); savedEditorRange = null; $('custom-image-width').value = ''; }

$('login-open').addEventListener('click', () => { if (!configured) { setMessage('login-message', 'Add your Supabase URL and key in js/backend/config.js first.', true); } loginDialog.showModal(); });
$('login-close').addEventListener('click', () => loginDialog.close());
$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!supabase) return setMessage('login-message', 'Supabase is not configured yet. See README.md.', true);
  const button = $('login-submit'); button.disabled = true; button.textContent = 'Logging in…';
  const { error } = await supabase.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
  button.disabled = false; button.textContent = 'Log in';
  if (error) return setMessage('login-message', error.message, true);
  loginDialog.close(); $('login-form').reset(); setMessage('login-message', '');
});
$('logout-button').addEventListener('click', async () => { await supabase?.auth.signOut(); closeEditor(); });
$('new-post-button').addEventListener('click', () => openEditor());
$('close-editor').addEventListener('click', closeEditor);
$('cancel-edit').addEventListener('click', closeEditor);

// Formatting controls act on the editable content area.
const editor = $('post-content');
let selectedImage = null;

let savedEditorRange = null;
editor.addEventListener('keyup', saveEditorSelection);
editor.addEventListener('mouseup', saveEditorSelection);
editor.addEventListener('input', saveEditorSelection);
document.addEventListener('selectionchange', saveEditorSelection);
function saveEditorSelection() {
  const selection = window.getSelection();
  if (selection?.rangeCount && editor.contains(selection.anchorNode)) {
    savedEditorRange = selection.getRangeAt(0).cloneRange();
  }
}
function restoreEditorSelection() {
  editor.focus();
  if (savedEditorRange && editor.contains(savedEditorRange.commonAncestorContainer)) {
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(savedEditorRange);
  }
}

document.querySelectorAll('[data-command]').forEach(button => button.addEventListener('click', () => {
  restoreEditorSelection();
  document.execCommand(button.dataset.command, false, button.dataset.value || null);
}));

// Font size: use execCommand's largest size temporarily, then convert it to an explicit pixel size.
$('font-size')?.addEventListener('change', (event) => {
  const size = Number(event.target.value);
  if (!Number.isFinite(size) || size < 10 || size > 72) {
    setMessage('editor-message', 'Text size must be between 10 and 72 px.', true);
    return;
  }
  restoreEditorSelection();
  document.execCommand('fontSize', false, '7');
  editor.querySelectorAll('font[size="7"]').forEach(node => {
    const span = document.createElement('span');
    span.style.fontSize = `${size}px`;
    while (node.firstChild) span.append(node.firstChild);
    node.replaceWith(span);
  });
  event.target.value = '';
  saveEditorSelection();
});

$('text-color')?.addEventListener('input', (event) => {
  restoreEditorSelection();
  document.execCommand('foreColor', false, event.target.value);
});

// Select images and keep the width control synchronized with the rendered width.
function selectImage(image) {
  if (selectedImage) selectedImage.classList.remove('editor-image-selected');
  selectedImage = image;
  if (selectedImage) {
    selectedImage.classList.add('editor-image-selected');
    $('custom-image-width').value = Math.round(selectedImage.getBoundingClientRect().width) || '';
  } else $('custom-image-width').value = '';
}
editor.addEventListener('click', (event) => {
  if (event.target instanceof HTMLImageElement) selectImage(event.target);
  else if (!event.target.closest('.editor-image-controls')) selectImage(null);
});

function applyImageWidth(value) {
  if (!selectedImage || !editor.contains(selectedImage)) return setMessage('editor-message', 'Select an image in the editor first.', true);
  const width = Number(value);
  if (!Number.isFinite(width) || width < 40 || width > 2400) return setMessage('editor-message', 'Image width must be between 40 and 2400 px.', true);
  selectedImage.style.width = `${width}px`;
  selectedImage.style.maxWidth = '100%';
  selectedImage.style.height = 'auto';
  selectedImage.style.boxSizing = 'border-box';
  $('custom-image-width').value = Math.round(selectedImage.getBoundingClientRect().width);
  setMessage('editor-message', `Image width set to ${Math.round(selectedImage.getBoundingClientRect().width)}px.`);
}
$('apply-custom-image-width')?.addEventListener('click', () => applyImageWidth($('custom-image-width')?.value));
$('custom-image-width')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); applyImageWidth(event.currentTarget.value); }
});
$('image-align-left')?.addEventListener('click', () => alignSelectedImage('left'));
$('image-align-center')?.addEventListener('click', () => alignSelectedImage('center'));
$('image-align-right')?.addEventListener('click', () => alignSelectedImage('right'));
function alignSelectedImage(alignment) {
  if (!selectedImage || !editor.contains(selectedImage)) return setMessage('editor-message', 'Click an image in the editor first.', true);
  selectedImage.style.display = alignment === 'center' ? 'block' : 'inline-block';
  selectedImage.style.float = alignment === 'center' ? 'none' : alignment;
  selectedImage.style.margin = alignment === 'center' ? '14px auto' : (alignment === 'right' ? '8px 0 10px 16px' : '8px 16px 10px 0');
  selectedImage.style.verticalAlign = 'top';
  setMessage('editor-message', `Image aligned ${alignment}. Text wraps beside it when space allows.`);
}
function moveSelectedImage(direction) {
  if (!selectedImage || !editor.contains(selectedImage)) return setMessage('editor-message', 'Select an image in the editor first.', true);
  const sibling = direction < 0 ? selectedImage.previousElementSibling : selectedImage.nextElementSibling;
  if (!sibling) return setMessage('editor-message', 'The image is already at that position.');
  if (direction < 0) sibling.before(selectedImage); else sibling.after(selectedImage);
  selectImage(selectedImage);
}
$('image-move-up')?.addEventListener('click', () => moveSelectedImage(-1));
$('image-move-down')?.addEventListener('click', () => moveSelectedImage(1));
$('image-delete')?.addEventListener('click', () => {
  if (!selectedImage || !editor.contains(selectedImage)) {
    setMessage('editor-message', 'Select an image in the editor first.', true);
    return;
  }
  const parent = selectedImage.parentElement;
  selectedImage.remove();
  if (parent && parent !== editor && !parent.textContent.trim() && !parent.querySelector('img,video,iframe')) parent.remove();
  selectImage(null);
  setMessage('editor-message', 'Image removed from the article.');
});
$('add-link').addEventListener('click', () => {
  const url = prompt('Paste the link URL:'); if (!url) return;
  if (!/^https?:\/\//i.test(url)) return setMessage('editor-message', 'Use a full http:// or https:// URL.', true);
  $('post-content').focus(); document.execCommand('createLink', false, url);
});
$('add-image').addEventListener('click', () => $('image-input').click());
$('image-input').addEventListener('change', async (event) => {
  const files = [...event.target.files]; if (!files.length) return;
  if (!supabase || !state.user) return setMessage('editor-message', 'Log in and configure storage before uploading images.', true);
  for (const originalFile of files) {
    if (!originalFile.type.startsWith('image/')) continue;
    setMessage('editor-message', `Preparing ${originalFile.name}…`);
    let file;
    try { file = await compressImage(originalFile); }
    catch (error) { setMessage('editor-message', `Could not process ${originalFile.name}: ${error.message}`, true); continue; }
    if (file.size > 10 * 1024 * 1024) { setMessage('editor-message', `${originalFile.name} is still over the 10 MB limit after compression.`, true); continue; }
    const ext = file.type === 'image/webp' ? 'webp' : (originalFile.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${state.user.id}/${crypto.randomUUID()}.${ext}`;
    setMessage('editor-message', `Uploading ${originalFile.name} (${formatBytes(originalFile.size)})…`);
    const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, file, { upsert: false, contentType: file.type });
    if (error) { setMessage('editor-message', error.message, true); continue; }
    const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
    insertImage(data.publicUrl, originalFile.name);
  }
  setMessage('editor-message', 'Image upload complete. Drag images to rearrange them.'); event.target.value = '';
});

async function compressImage(file) {
  // Animated GIFs cannot be safely flattened to a still image, so preserve them.
  if (file.type === 'image/gif') return file;
  const maxWidth = 1600;
  const quality = 0.82;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d', { alpha: true });
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
  if (!blob) throw new Error('Your browser could not compress this image.');
  return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp', lastModified: Date.now() });
}
function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function insertImage(url, alt) {
  const img = document.createElement('img'); img.src = url; img.alt = alt; img.draggable = false; img.style.width = '300px'; img.style.float = 'left'; img.style.margin = '8px 16px 10px 0'; img.style.maxWidth = '100%'; img.style.height = 'auto';
  const selection = window.getSelection();
  if (selection?.rangeCount && $('post-content').contains(selection.anchorNode)) {
    const range = selection.getRangeAt(0); range.collapse(false); range.insertNode(img);
    
  } else { $('post-content').append(img); }
  if (selectedImage) selectedImage.classList.remove('editor-image-selected');
  selectedImage = img;
  img.classList.add('editor-image-selected');
}
// Pointer-based image repositioning avoids Chromium's native image drag ghost/stuck-image bug.
let pointerDrag = null;
editor.querySelectorAll('img').forEach(img => { img.draggable = false; });
editor.addEventListener('pointerdown', (event) => {
  if (!(event.target instanceof HTMLImageElement) || event.button !== 0) return;
  selectImage(event.target);
  pointerDrag = { image: event.target, startX: event.clientX, startY: event.clientY, moved: false };
});
document.addEventListener('pointermove', (event) => {
  if (!pointerDrag) return;
  if (Math.hypot(event.clientX - pointerDrag.startX, event.clientY - pointerDrag.startY) > 6) {
    pointerDrag.moved = true;
    pointerDrag.image.classList.add('editor-image-dragging');
  }
});
document.addEventListener('pointerup', (event) => {
  if (!pointerDrag) return;
  const drag = pointerDrag;
  pointerDrag = null;
  drag.image.classList.remove('editor-image-dragging');
  if (!drag.moved || !editor.contains(drag.image)) return;

  let range = document.caretRangeFromPoint?.(event.clientX, event.clientY) || null;
  if (!range && document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(event.clientX, event.clientY);
    if (pos) { range = document.createRange(); range.setStart(pos.offsetNode, pos.offset); range.collapse(true); }
  }
  if (!range || !editor.contains(range.startContainer)) {
    setMessage('editor-message', 'Drop inside the article to move the image.', true);
    return;
  }
  const node = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
  const targetImage = node?.closest?.('img');
  if (targetImage === drag.image) return;
  if (targetImage && editor.contains(targetImage)) {
    const rect = targetImage.getBoundingClientRect();
    targetImage.parentNode.insertBefore(drag.image, event.clientY < rect.top + rect.height / 2 ? targetImage : targetImage.nextSibling);
  } else {
    range.insertNode(drag.image);
  }
  selectImage(drag.image);
  setMessage('Image moved.');
});


function slugify(value) {
  return value.toLowerCase().trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'post';
}

$('post-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!supabase || !state.user) return setMessage('editor-message', 'You need to be logged in to save posts.', true);
  const title = $('post-title').value.trim();
  const content = safeHtml($('post-content').innerHTML);
  if (!title) return setMessage('editor-message', 'Please add a title.', true);
  if (!content.replace(/<[^>]*>/g, '').trim() && !content.includes('<img')) return setMessage('editor-message', 'Add some content before saving.', true);
  const isPublished = $('post-published').checked;
  const existingPost = state.posts.find(item => item.id === state.editingId);
  const slug = existingPost && existingPost.title === title
    ? existingPost.slug
    : `${slugify(title)}-${crypto.randomUUID().slice(0, 8)}`;
  const payload = {
    title,
    slug,
    excerpt: $('post-excerpt').value.trim(),
    content: { html: content, section: SECTION },
    status: isPublished ? 'published' : 'draft',
    author_id: state.user.id,
    published_at: isPublished ? (existingPost?.published_at || new Date().toISOString()) : null
  };
  const button = $('save-post'); button.disabled = true; button.textContent = 'Saving…';
  const result = state.editingId
    ? await supabase.from('posts').update(payload).eq('id', state.editingId)
    : await supabase.from('posts').insert(payload);
  button.disabled = false; button.textContent = state.editingId ? 'Save changes' : 'Publish post';
  if (result.error) return setMessage('editor-message', result.error.message, true);
  closeEditor(); await loadPosts();
});

$('posts-list').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  if (button.dataset.action === 'toggle-content') {
    const card = button.closest('.post-card');
    const body = card?.querySelector('.post-body');
    if (!body) return;
    const expanded = body.classList.toggle('post-body-expanded');
    body.classList.toggle('post-body-collapsed', !expanded);
    button.setAttribute('aria-expanded', String(expanded));
    button.innerHTML = expanded ? 'Show less <span aria-hidden="true">↑</span>' : 'Show more <span aria-hidden="true">↓</span>';
    return;
  }
  if (!state.user) return;
  const post = state.posts.find(item => String(item.id) === button.dataset.id); if (!post) return;
  if (button.dataset.action === 'edit') openEditor(post);
  if (button.dataset.action === 'delete' && confirm(`Delete “${post.title}”? This cannot be undone.`)) {
    const { error } = await supabase.from('posts').delete().eq('id', post.id);
    if (error) alert(error.message); else await loadPosts();
  }
});



if (supabase) {
  const { data: { session } } = await supabase.auth.getSession();
  setAdminUI(session?.user || null);
  supabase.auth.onAuthStateChange((_event, sessionNow) => { setAdminUI(sessionNow?.user || null); loadPosts(); });
  await loadPosts();
} else { setAdminUI(null); showSetupNotice(); }
