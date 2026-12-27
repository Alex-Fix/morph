import { codeEditor } from './code-editor';
import { feedback } from './feedback';
import { jobs } from './jobs';
import { licences } from './licences';
import { offline } from './offline';
import { open } from './open';
import { privacy } from './privacy';
import { shell } from './shell';
import { units } from './units';
import { dict as t_common } from './tools/common';
import { dict as t_cards } from './tools/cards';
import { dict as t_archive } from './tools/archive';
import { dict as t_python } from './tools/python';
import { dict as t_javascript } from './tools/javascript';
import { dict as t_csharp } from './tools/csharp';
import { dict as t_sqlite } from './tools/sqlite';
import { dict as t_bgremove } from './tools/bgremove';
import { dict as t_audio } from './tools/audio';
import { dict as t_batch } from './tools/batch';
import { dict as t_color } from './tools/color';
import { dict as t_crypto } from './tools/crypto';
import { dict as t_csv } from './tools/csv';
import { dict as t_data } from './tools/data';
import { dict as t_docs } from './tools/docs';
import { dict as t_encode } from './tools/encode';
import { dict as t_format } from './tools/format';
import { dict as t_gen } from './tools/gen';
import { dict as t_hash } from './tools/hash';
import { dict as t_ids } from './tools/ids';
import { dict as t_image } from './tools/image';
import { dict as t_imgedit } from './tools/imgedit';
import { dict as t_json } from './tools/json';
import { dict as t_markdown } from './tools/markdown';
import { dict as t_pdf } from './tools/pdf';
import { dict as t_photo } from './tools/photo';
import { dict as t_qr } from './tools/qr';
import { dict as t_openapi } from './tools/openapi';
import { dict as t_datauri } from './tools/datauri';
import { dict as t_curl } from './tools/curl';
import { dict as t_help } from './tools/help';
import { dict as t_query } from './tools/query';
import { dict as t_sheet } from './tools/sheet';
import { dict as t_svg } from './tools/svg';
import { dict as t_subtitles } from './tools/subtitles';
import { dict as t_text } from './tools/text';
import { dict as t_time } from './tools/time';
import { dict as t_topdf } from './tools/topdf';
import { dict as t_types } from './tools/types';
import { dict as t_utils } from './tools/utils';
import { dict as t_video } from './tools/video';
import { dict as t_yaml } from './tools/yaml';
import { dict as t_guide } from './tools/guide';

/** Everything for this language. Loaded only when the language is used. */
export const dict: Readonly<Record<string, string>> = {
  ...shell, ...open, ...offline, ...privacy, ...feedback, ...codeEditor, ...jobs, ...licences, ...units,
  ...t_common,
  ...t_cards,
  ...t_audio,
  ...t_archive,
  ...t_python,
  ...t_javascript,
  ...t_csharp,
  ...t_sqlite,
  ...t_bgremove,
  ...t_batch,
  ...t_color,
  ...t_crypto,
  ...t_csv,
  ...t_data,
  ...t_docs,
  ...t_encode,
  ...t_format,
  ...t_gen,
  ...t_hash,
  ...t_ids,
  ...t_image,
  ...t_imgedit,
  ...t_json,
  ...t_markdown,
  ...t_pdf,
  ...t_photo,
  ...t_qr,
  ...t_openapi,
  ...t_datauri,
  ...t_curl,
  ...t_help,
  ...t_query,
  ...t_sheet,
  ...t_svg,
  ...t_subtitles,
  ...t_text,
  ...t_time,
  ...t_topdf,
  ...t_types,
  ...t_utils,
  ...t_video,
  ...t_yaml,
  ...t_guide,
};
