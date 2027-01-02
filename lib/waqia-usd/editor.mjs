export const editorPolicy="default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

export function editorHtml(local=false){
  return `<!doctype html>
<html lang="en"${local?" data-local":""}>
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Category slides · Waqia USD | SEN</title>
<link rel="icon" href="/brand/sen-official-logo.png">
<link rel="stylesheet" href="/waqia-usd/editor.css">
<script type="module" src="/waqia-usd/editor.mjs"></script>
</head>
<body>
<header><div class="wrap bar">
  <img class="logo" alt="SEN" src="/brand/sen-official-logo.png">
  <a href="/admin/website">Public Website</a><span class="arrow">›</span><b>Waqia USD</b>
  <span class="space"></span>${local?'<span class="local">Local preview</span>':""}
  <a id="visit" target="_blank" rel="noopener" href="${local?"http://127.0.0.1:46455/":"https://waqia.sen.com.bd/"}">View website <span aria-hidden="true">↗</span></a>
</div></header>
<main class="wrap">
  <div class="heading">
    <div><h1>Category slides</h1><p>Edit one homepage slide at a time. Changes only affect Waqia USD.</p></div>
    <div class="actions"><span id="status" role="status">Loading categories…</span>
      <button type="button" id="save" disabled>Save draft</button>
      <button type="button" id="publish" class="primary" disabled>${local?"Apply locally":"Publish slide"}</button>
    </div>
  </div>
  <div id="error" role="alert" hidden></div>
  <div id="workspace" hidden>
    <aside>
      <div class="listTitle"><h2>Categories</h2><small id="count"></small></div>
      <label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg><input type="search" aria-label="Search categories" id="search" placeholder="Search categories"></label>
      <nav id="list" aria-label="SEN categories"></nav>
    </aside>
    <section class="content" aria-label="Slide editor">
      <div class="preview">
        <div class="stage">
          <img class="slide-image" alt=""><div class="studio" aria-hidden="true"></div>
          <div class="copy"><strong>WAQIA</strong><h2></h2><p></p><span class="cta"></span></div>
        </div>
        <div class="controls"><button type="button" id="play" aria-label="Pause preview"></button>
          <span id="timer"></span><div class="track"><i></i></div><span id="duration"></span>
          <span class="previewLabel">Slide preview</span>
        </div>
      </div>
      <form id="settings" autocomplete="off">
        <fieldset id="visual">
          <h2><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10"/></svg>Visual &amp; timing</h2>
          <div class="modes" role="group" aria-label="Display mode">
            <button type="button" data-mode="model">3D animation</button>
            <button type="button" data-mode="image">Image</button>
            <button type="button" data-mode="both">3D + image</button>
          </div>
          <label>3D model<select id="model"></select></label>
          <div class="two">
            <label>Duration (seconds)<input type="number" min="2" max="60" step="1" id="seconds" required></label>
            <label>Animation loops<select id="cycles"><option value="1">Once</option><option value="2">Twice</option><option value="3">Three times</option></select></label>
          </div>
          <label class="upload"><img id="thumb" hidden alt="Selected image"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5"/></svg><span><b id="uploadText">Upload image</b><small>JPG, PNG or WebP · Up to 4 MB</small></span>
            <input type="file" id="file" accept="image/jpeg,image/png,image/webp" aria-label="Upload slide image"></label>
          <div class="note"><small id="hint">Use product or equipment photos without people.</small><button type="button" id="remove" hidden>Remove</button></div>
        </fieldset>
        <fieldset id="text">
          <h2><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V4h18v3M12 4v16M8 20h8"/></svg>Slide content <small>English</small></h2>
          <label>Headline<input id="title" type="text"></label>
          <label>Description<textarea id="details" rows="3"></textarea></label>
          <div class="two captions">
            <label>Navigation caption<input id="summary" type="text"></label>
            <label>Button label<input id="label" type="text"></label>
          </div>
          <small>Leave a field blank to use its default text.</small>
        </fieldset>
        <div class="more">
          <button id="reset" type="button">Reset to defaults</button>
          <button id="discard" type="button">Discard draft</button>
          <button id="restore" type="button">Restore previous</button>
          <span id="selection"></span>
        </div>
      </form>
    </section>
  </div>
</main></body></html>`;
}
