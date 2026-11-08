"""Synthetic OOXML fixtures. Hand-authored OMML; Python stdlib ZIP, not MathBridge export.
No file here is represented as Microsoft Word-created or Word clipboard evidence.
"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
M='http://schemas.openxmlformats.org/officeDocument/2006/math'
W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
def r(text):return '<m:r><m:t>'+text+'</m:t></m:r>'
def f(a,b):return '<m:f><m:num>'+a+'</m:num><m:den>'+b+'</m:den></m:f>'
def sup(a,b):return '<m:sSup><m:e>'+a+'</m:e><m:sup>'+b+'</m:sup></m:sSup>'
expressions=[r('x'),f(r('1'),r('2')),f(r('1'),r('1+')+f(r('x'),r('2'))),sup(r('x'),r('2')),'<m:sSub><m:e>'+r('x')+'</m:e><m:sub>'+r('i')+'</m:sub></m:sSub>','<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>'+r('x')+'</m:e></m:rad>',r('α+β')]
for op,lo,hi,body in [('∑','i=1','n',sup(r('i'),r('2'))),('∫','0','1',sup(r('x'),r('2'))+r('dx'))]:
 expressions.append('<m:nary><m:naryPr><m:chr m:val="'+op+'"/><m:limLoc m:val="subSup"/></m:naryPr><m:sub>'+r(lo)+'</m:sub><m:sup>'+r(hi)+'</m:sup><m:e>'+body+'</m:e></m:nary>')
expressions.append('<m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val="]"/></m:dPr><m:e><m:m>'+''.join('<m:mr>'+''.join('<m:e>'+r(str(i))+'</m:e>' for i in row)+'</m:mr>' for row in [(1,2),(3,4)])+'</m:m></m:e></m:d>')
def math(body,display=False):
 x='<m:oMath>'+body+'</m:oMath>'
 return '<m:oMathPara>'+x+'</m:oMathPara>' if display else x
paragraphs=['<w:p><w:r><w:t xml:space="preserve">Case '+str(i+1)+': </w:t></w:r>'+math(e,i%2==1)+'</w:p>' for i,e in enumerate(expressions)]
paragraphs+=['<w:p><w:r><w:t xml:space="preserve">Before </w:t></w:r>'+math(expressions[1])+'<w:r><w:t xml:space="preserve"> after.</w:t></w:r></w:p>','<w:p><w:r><w:t>Own line follows.</w:t></w:r></w:p><w:p>'+math(expressions[5],True)+'</w:p>']
def parts(body):return {'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>','_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+R+'/officeDocument" Target="word/document.xml"/></Relationships>','word/document.xml':'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="'+W+'" xmlns:m="'+M+'"><w:body>'+body+'<w:sectPr/></w:body></w:document>'}
for name,ps in [('synthetic-corpus.docx',parts(''.join(paragraphs))),('synthetic-fraction.docx',parts('<w:p><w:r><w:t xml:space="preserve">Before </w:t></w:r>'+math(expressions[1])+'<w:r><w:t xml:space="preserve"> after.</w:t></w:r></w:p>'))]:
 with ZipFile(Path(__file__).parent/name,'w',ZIP_DEFLATED) as z:
  for path,text in ps.items():z.writestr(path,text)
