"""Actual LibreOffice UNO validation, NOT Microsoft Word validation. Test-owned synthetic input only."""
from pathlib import Path
import json,time,subprocess,xml.etree.ElementTree as ET,zipfile
import uno
from com.sun.star.beans import PropertyValue
root=Path(__file__).resolve().parents[1]
evidence=root/'docs/evidence/stage3-9';evidence.mkdir(parents=True,exist_ok=True)
def prop(name,value):
 p=PropertyValue();p.Name=name;p.Value=value;return p
def url(p):return uno.systemPathToFileUrl(str(p.resolve()))
local=uno.getComponentContext();resolver=local.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver',local)
context=None
for _ in range(60):
 try:context=resolver.resolve('uno:socket,host=127.0.0.1,port=9227;urp;StarOffice.ComponentContext');break
 except Exception:time.sleep(.2)
if context is None:raise RuntimeError('Isolated LibreOffice UNO did not become available')
sm=context.ServiceManager;desktop=sm.createInstanceWithContext('com.sun.star.frame.Desktop',context)
record={'application':'LibreOffice','version':subprocess.check_output(['libreoffice','--version'],text=True).strip(),'microsoftWord':'NOT YET VERIFIED','fixtureOrigin':'MathBridge export from a labeled synthetic source; opened and edited by actual LibreOffice','checks':[]}
doc=None
try:
 doc=desktop.loadComponentFromURL(url(evidence/'fraction-export.docx'),'_blank',0,(prop('Hidden',False),prop('MacroExecutionMode',uno.getConstantByName('com.sun.star.document.MacroExecMode.NEVER_EXECUTE')),prop('UpdateDocMode',uno.getConstantByName('com.sun.star.document.UpdateDocMode.NO_UPDATE'))))
 objects=doc.getEmbeddedObjects();names=objects.getElementNames();assert len(names)==1,names
 wrapper=objects.getByName(names[0]);formula=wrapper.getEmbeddedObject();record['beforeFormula']=formula.getPropertyValue('Formula');assert 'over' in record['beforeFormula']
 formula.setPropertyValue('Formula','{3} over {4}');record['editedFormula']=formula.getPropertyValue('Formula');assert '3' in record['editedFormula'] and '4' in record['editedFormula']
 output=evidence/'libreoffice-edited.docx';doc.storeToURL(url(output),(prop('FilterName','Office Open XML Text'),prop('Overwrite',True)))
 doc.storeToURL(url(evidence/'libreoffice-render.pdf'),(prop('FilterName','writer_pdf_Export'),prop('Overwrite',True)))
 # Actual native application Copy dispatch, inspected separately using the independent X11 client.
 doc.getCurrentController().select(wrapper)
 dispatcher=sm.createInstanceWithContext('com.sun.star.frame.DispatchHelper',context)
 dispatcher.executeDispatch(doc.getCurrentController().getFrame(),'.uno:Copy','',0,())
 time.sleep(.5)
 targets=subprocess.check_output(['xclip','-selection','clipboard','-out','-target','TARGETS'],timeout=5).decode('utf-8','replace');record['x11Targets']=targets.splitlines()
 (evidence/'libreoffice-clipboard-targets.txt').write_text(targets)
 for mime in ['text/plain;charset=utf-8','text/plain','text/html','application/mathml+xml']:
  if mime in record['x11Targets']:
   value=subprocess.check_output(['xclip','-selection','clipboard','-out','-target',mime],timeout=5)
   if len(value)<=1_000_000:(evidence/('libreoffice-clipboard-'+mime.split('/')[1].replace(';','_').replace('=','_')+'.txt')).write_bytes(value)
 with zipfile.ZipFile(output) as z:
  xml=ET.fromstring(z.read('word/document.xml'));ns={'m':'http://schemas.openxmlformats.org/officeDocument/2006/math'};record['nativeFractions']=len(xml.findall('.//m:f',ns));assert record['nativeFractions']==1
 doc.close(True);doc=None
 again=desktop.loadComponentFromURL(url(output),'_blank',0,(prop('Hidden',True),))
 againFormula=again.getEmbeddedObjects().getByName(again.getEmbeddedObjects().getElementNames()[0]).getEmbeddedObject().getPropertyValue('Formula');record['reopenedFormula']=againFormula;assert '3' in againFormula and '4' in againFormula;again.close(True)
 record['checks']=['DOCX loaded as native editable Formula object','actual Formula property changed from 1/2 to 3/4','saved DOCX has native m:f markup','DOCX reopened as editable Formula object','PDF rendering created by LibreOffice','actual application clipboard dispatched and X11 targets recorded'];record['verdict']='VERIFIED for LibreOffice only'
except Exception as e:
 record['verdict']='FAILED';record['error']=str(e);raise
finally:
 (evidence/'libreoffice.json').write_text(json.dumps(record,ensure_ascii=False,indent=2))
 if doc:
  try:doc.close(True)
  except Exception:pass
 desktop.terminate()
print(json.dumps(record,ensure_ascii=False,indent=2))
