// What the page may use from the core, and where it comes from. The build turns this into one bundle.
export {
  UNTITLED,
  emptyStore,
  readStore,
  newId,
  projectList,
  freeName,
  duplicateProject,
  removeProject,
  findCommands,
  addVersion,
  removeVersion,
} from './appstate.mjs';
export { bandNames, kindOf, ledColour, screenBox, artBody, thumb, roomRect } from './art.mjs';
export { makeRunner, expected, sayVolts, testPlan, mismatch, findFault } from './bench.mjs';
export {
  cutList,
  cutSheet,
  bareEnds,
  padName,
  chosenColour,
  setWireColour,
  setNetColour,
  WIRE_COLOURS,
  WIRE_GAUGES,
  wireSpec,
  setWireSpec,
  lockWire,
} from './cutlist.mjs';
export { wirePaths } from './wirepath.mjs';
export { toBread, fromBread } from './breadmove.mjs';
export { holeExists, holeName, breadRot } from './breadboard.mjs';
export * as CASE from './enclosure.mjs';
export { toCase, toBoard, moveLead, jumperTo, addLead, dropLead, setLeadLength, withNewLeads } from './leads.mjs';
export { findingKey, findingTitle, notIgnored, ignore, restore } from './ignore.mjs';
export { mentions, CAPPED, addParts, PART_WORDS } from './intent.mjs';
export { changeNote } from './changes.mjs';
export { twoBoards } from './multidemo.mjs';
export { writePdf } from './pdfwrite.mjs';
export { datasheet, pageTexts, REPO, PAGE, LINK_BOX } from './datasheet.mjs';
export { boardOf, brainOf, brainsOf, programOf, withProgram, filesOf, withFiles, speaks } from './boards.mjs';
export {
  MOST_FILES,
  MOST_TEXT,
  PROGRAM_FILE,
  caseTwin,
  mainName,
  validName,
  lineBase,
  placeOf,
  lineText,
} from './sources.mjs';
export { partList } from './bom.mjs';
export { lvs, drc, erc } from './checks.mjs';
export { relabel, lPath, addConductor, endsAt, removeConductor, reroute, routeStats } from './copper.mjs';
export {
  makeCatalog,
  newDoc,
  pinHoles,
  hanging,
  bodyRect,
  netMap,
  allPins,
  addPart,
  toggleFixed,
  keepManual,
  connect,
  renameNet,
  withRoutes,
  canStand,
  partDef,
  shifted,
  nameTaken,
} from './doc.mjs';
export { svg } from './draw.mjs';
export { addNote, setNote, moveTag } from './notes.mjs';
export { buildScene } from './scene.mjs';
export { glb } from './gltf.mjs';
export * as VIEW3D from './camera.mjs';
export { sayAmps, explain, working } from './explain.mjs';
export { kicadPcb, gerberFiles } from './pcb.mjs';
export { makeZip } from './zip.mjs';
export { stepFile } from './step.mjs';
export { DEMO_GROUPS, DEMOS, sentenceDemo } from './demos.mjs';
export { exportNetlist, exportSpice, exportBom, exportShopping, exportWires, exportReport } from './exports.mjs';
export { circuitHash, progress } from './flow.mjs';
export {
  extract,
  insertBlock,
  moveGroup,
  removeGroup,
  partsInside,
  turnGroup,
  lockGroup,
  alignGroup,
  spreadGroup,
} from './group.mjs';
export { guide, marksOf, spoken } from './guide.mjs';
export { guidebook } from './guidebook.mjs';
export { hpwl } from './layout.mjs';
export { isKicad, importKicad, isUpdateOf, updateFromKicad } from './kicad.mjs';
export { isSchematic, isOldSchematic, readSchematic } from './kicadsch.mjs';
export { isWokwi, importWokwi } from './wokwi.mjs';
export { isZip, readZip } from './zip.mjs';
export { cornerMounts, resized, toggleMount } from './mounts.mjs';
export { MOVES, measure } from './measure.mjs';
export { measurable, sizeOf, setMeasured, useParts } from './measured.mjs';
export { DIMS, dimsOf, setDim, boardSize, pitchNow } from './dims.mjs';
export { footprintSheet } from './footprint.mjs';
export { wrongPinoutUrl } from './report.mjs';
export { parseValue, isGround, isResistor } from './names.mjs';
export {
  PIN_ROLES,
  guessRole,
  makeOwn,
  addOwn,
  dropOwn,
  freeOwnId,
  ownParts,
  ownUsed,
  parseWithOwn,
} from './parts.mjs';
export { perspective, spans, straighten, lookAt, compare as comparePhoto } from './photo.mjs';
export { autoPlace, fitBoard } from './place.mjs';
export { optimiseSteps, trimBoard } from './optimise.mjs';
export { canReorder, orderOf, setPinout } from './pinout.mjs';
export { readPlot } from './plot.mjs';
export { parseProject } from './project.mjs';
export { generate, circuitAsked, RECIPES } from './recipes.mjs';
export { SerialLink } from './serial.mjs';
export { compareOutput } from './compare.mjs';
export { SHARE_ADDRESS, isShare, packShare, readShare, shareAddress } from './share.mjs';
export { powerBudget, mcuPinCheck, score } from './review.mjs';
export { regulatorOf, regulatorState } from './regulators.mjs';
export { route, compareRouters, minimizeJumpers } from './route.mjs';
export { schematic, printSheet, elbows } from './schematic.mjs';
export {
  addFromSheet,
  drawWire,
  bendWire,
  stubLabel,
  slide,
  eraseLabel,
  eraseWire,
  moveSymbol,
  pruneSheet,
  sheetLayout,
  shownDrawing,
  autoDrawn,
  tidySheet,
  turnSymbol,
  SHEET_GRID,
} from './sheet.mjs';
export { Signals, bytesOf, nameTalk, sayTalk, spiWires } from './signals.mjs';
export { isSimulated, simNetlist } from './sim.mjs';
export { exportSketch } from './sketch.mjs';
export { boardPins } from './roles.mjs';
export { exportPython } from './pystarter.mjs';
export {
  fits,
  links,
  snap,
  settle,
  FIXABLE,
  applyFix,
  removeWithHelpers,
  rewire,
  follow,
  dropGrow,
  drop,
  withBoard,
} from './smart.mjs';
export { compareStock, readStock, setStock, stockOf, useUp } from './stock.mjs';
export { toStrip, toggleCut } from './strip.mjs';
export { TOLERANCE, tolerances } from './tolerance.mjs';
export { clone, cleanText, esc } from './util.mjs';
// running code on a board
export * as MCU from './mcu.mjs';
export { makeBackup, readBackup, isBackup } from './backup.mjs';
export { searchParts } from './search.mjs';
export { shrinkBoard } from './optimise.mjs';
export { probeOf } from './probe.mjs';
export { causeOf } from './cause.mjs';
export { newerReleases, notesHtml } from './update.mjs';
