export {
  docxAdapter,
  decodeDocx,
  encodeDocx,
  inspectDocx,
  DOCX_MIME,
} from "./docx";
export { ommlAdapter, importOmml, exportOmml } from "./omml";
import { docxAdapter } from "./docx";
/** Auditable optional binary registry; never imported by the chat/core SDK. */
export const documentAdapters = Object.freeze([docxAdapter]);
