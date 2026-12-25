// The one progress bar for work that takes a while, with a Stop button. It only shows after a second.

let job = null;
function drawBusy() {
  const bar = $('busy');
  bar.hidden = !job?.shown;
  if (bar.hidden) return;
  const share = Math.round(100 * job.share);
  $('busylabel').textContent = job.label;
  $('busybar').setAttribute('aria-valuenow', share);
  $('busybar').firstElementChild.style.width = `${share}%`;
  $('busyshare').textContent = `${share}%`;
  $('busystop').hidden = !job.stop;
}
// starts a job and returns how to report on it
function busy(label, stop) {
  const me = { label, stop, share: 0, shown: false };
  me.timer = setTimeout(() => {
    me.shown = true;
    drawBusy();
  }, 1000);
  job = me;
  return {
    set(share) {
      me.share = share;
      if (job === me) drawBusy();
    },
    end() {
      clearTimeout(me.timer);
      if (job === me) {
        job = null;
        drawBusy();
      }
    },
  };
}
$('busystop').onclick = () => job?.stop();
