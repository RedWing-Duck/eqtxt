"""Independent Python stdlib ZIP/XML inspection of generated verification artifacts."""
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET
import json
root=Path(__file__).resolve().parents[1];out=[];m='http://schemas.openxmlformats.org/officeDocument/2006/math'
for name in ['corpus-export.docx','fraction-export.docx','browser-edited.docx','libreoffice-edited.docx']:
 path=root/'docs/evidence/stage3-9'/name
 if not path.exists():continue
 with ZipFile(path) as z:
  assert z.testzip() is None
  document=ET.fromstring(z.read('word/document.xml'))
  counts={tag:len(document.findall('.//{'+m+'}'+tag)) for tag in ['oMath','oMathPara','f','sSup','sSub','rad','nary','m']}
  assert counts['oMath']>0
  assert not document.findall('.//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}drawing')
  out.append({'path':name,'entries':z.namelist(),'mathElements':counts,'tool':'Python zipfile + ElementTree, independent of application reader'})
(root/'docs/evidence/stage3-9/package-inspection.json').write_text(json.dumps(out,indent=2));print(json.dumps(out,indent=2))
