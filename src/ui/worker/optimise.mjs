// The layout search in a thread of its own, so the page stays free while it runs.
import { makeCatalog } from '../../core/doc.mjs';
import { optimiseSteps } from '../../core/optimise.mjs';

// gets { doc, parts: the catalogue entries it needs }, sends { done, total, best } and at the end { result }
globalThis.onmessage = ({ data: { doc, parts } }) => {
  const work = optimiseSteps(doc, makeCatalog({ parts }));
  let step = work.next(),
    told = 0;
  while (!step.done) {
    if (performance.now() - told > 100) {
      globalThis.postMessage(step.value);
      told = performance.now();
    }
    step = work.next();
  }
  globalThis.postMessage({ result: step.value });
};
