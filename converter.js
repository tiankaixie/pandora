/*
  Input: PDF file (ArrayBuffer), PDF.js library
  Output: MOBI format blob for Kindle
  Pos: Core conversion logic - PDF parsing and MOBI generation
  If this file is updated, you must update this header and the parent folder's README.md.
*/

class PDFToMOBIConverter {
    constructor() {
        this.pages = [];
        this.images = [];
        this.metadata = {
            title: 'Untitled',
            author: 'Unknown'
        };
    }

    setMetadata(title, author) {
        if (title) this.metadata.title = title;
        if (author) this.metadata.author = author;
    }

    async parsePDF(arrayBuffer, progressCallback) {
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        const totalPages = pdf.numPages;
        this.pages = [];
        this.images = [];

        for (let i = 1; i <= totalPages; i++) {
            progressCallback(`解析页面 ${i}/${totalPages}...`, (i / totalPages) * 50);

            const page = await pdf.getPage(i);
            const pageData = await this.extractPageContent(page);
            this.pages.push(pageData);
        }

        return this.pages;
    }

    async extractPageContent(page) {
        const textContent = await page.getTextContent();
        const viewport = page.getViewport({ scale: 1 });

        const pageWidth = viewport.width;
        const pageHeight = viewport.height;

        const textItems = textContent.items.map(item => ({
            text: item.str,
            x: item.transform[4],
            y: pageHeight - item.transform[5],
            width: item.width,
            height: item.height,
            fontName: item.fontName,
            fontSize: Math.abs(item.transform[0]) || 12
        }));

        const sortedItems = textItems.sort((a, b) => {
            const yDiff = a.y - b.y;
            if (Math.abs(yDiff) > 5) return yDiff;
            return a.x - b.x;
        });

        const lines = this.groupIntoLines(sortedItems, pageHeight);
        const paragraphs = this.groupIntoParagraphs(lines);

        let pageImages = [];
        try {
            const operatorList = await page.getOperatorList();
            for (let i = 0; i < operatorList.fnArray.length; i++) {
                if (operatorList.fnArray[i] === pdfjsLib.OPS.paintImageXObject) {
                    const imageName = operatorList.argsArray[i][0];
                    try {
                        const img = await this.extractImage(page, imageName);
                        if (img) {
                            pageImages.push(img);
                        }
                    } catch (e) {
                        console.warn('Failed to extract image:', e);
                    }
                }
            }
        } catch (e) {
            console.warn('Failed to get operator list:', e);
        }

        return {
            paragraphs,
            images: pageImages,
            width: pageWidth,
            height: pageHeight
        };
    }

    async extractImage(page, imageName) {
        try {
            const objs = page.objs;
            const imgData = await new Promise((resolve, reject) => {
                objs.get(imageName, (data) => {
                    if (data) resolve(data);
                    else reject(new Error('Image not found'));
                });
            });

            if (!imgData || !imgData.data) return null;

            const canvas = document.createElement('canvas');
            canvas.width = imgData.width;
            canvas.height = imgData.height;
            const ctx = canvas.getContext('2d');

            const imageData = ctx.createImageData(imgData.width, imgData.height);

            if (imgData.data.length === imgData.width * imgData.height * 4) {
                imageData.data.set(imgData.data);
            } else if (imgData.data.length === imgData.width * imgData.height * 3) {
                for (let i = 0, j = 0; i < imgData.data.length; i += 3, j += 4) {
                    imageData.data[j] = imgData.data[i];
                    imageData.data[j + 1] = imgData.data[i + 1];
                    imageData.data[j + 2] = imgData.data[i + 2];
                    imageData.data[j + 3] = 255;
                }
            } else {
                return null;
            }

            ctx.putImageData(imageData, 0, 0);

            return {
                dataUrl: canvas.toDataURL('image/jpeg', 0.85),
                width: imgData.width,
                height: imgData.height
            };
        } catch (e) {
            return null;
        }
    }

    groupIntoLines(items, pageHeight) {
        const lines = [];
        let currentLine = [];
        let lastY = null;

        for (const item of items) {
            if (lastY === null || Math.abs(item.y - lastY) <= 5) {
                currentLine.push(item);
            } else {
                if (currentLine.length > 0) {
                    lines.push({
                        items: currentLine.sort((a, b) => a.x - b.x),
                        y: lastY,
                        fontSize: Math.max(...currentLine.map(i => i.fontSize))
                    });
                }
                currentLine = [item];
            }
            lastY = item.y;
        }

        if (currentLine.length > 0) {
            lines.push({
                items: currentLine.sort((a, b) => a.x - b.x),
                y: lastY,
                fontSize: Math.max(...currentLine.map(i => i.fontSize))
            });
        }

        return lines;
    }

    groupIntoParagraphs(lines) {
        const paragraphs = [];
        let currentParagraph = [];
        let lastLine = null;

        for (const line of lines) {
            const lineText = line.items.map(item => item.text).join(' ').trim();
            if (!lineText) continue;

            const isNewParagraph = lastLine && (
                Math.abs(line.y - lastLine.y) > lastLine.fontSize * 1.8 ||
                line.fontSize > lastLine.fontSize * 1.2 ||
                (line.items[0] && line.items[0].x > 50)
            );

            if (isNewParagraph && currentParagraph.length > 0) {
                paragraphs.push({
                    text: currentParagraph.join(' '),
                    fontSize: Math.max(...currentParagraph.map(() => lastLine.fontSize)),
                    isHeading: lastLine.fontSize > 14
                });
                currentParagraph = [];
            }

            currentParagraph.push(lineText);
            lastLine = line;
        }

        if (currentParagraph.length > 0 && lastLine) {
            paragraphs.push({
                text: currentParagraph.join(' '),
                fontSize: lastLine.fontSize,
                isHeading: lastLine.fontSize > 14
            });
        }

        return paragraphs;
    }

    generateHTML() {
        let html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${this.escapeHtml(this.metadata.title)}</title>
<style>
body { font-family: serif; line-height: 1.6; margin: 1em; }
h1, h2, h3 { margin-top: 1.5em; margin-bottom: 0.5em; }
p { margin-bottom: 1em; text-indent: 2em; }
.page-break { page-break-after: always; }
img { max-width: 100%; height: auto; display: block; margin: 1em auto; }
</style>
</head>
<body>
<h1>${this.escapeHtml(this.metadata.title)}</h1>
<p><em>作者: ${this.escapeHtml(this.metadata.author)}</em></p>
<hr/>
`;

        let imageIndex = 0;
        for (let i = 0; i < this.pages.length; i++) {
            const page = this.pages[i];

            for (const para of page.paragraphs) {
                if (para.isHeading) {
                    html += `<h2>${this.escapeHtml(para.text)}</h2>\n`;
                } else {
                    html += `<p>${this.escapeHtml(para.text)}</p>\n`;
                }
            }

            for (const img of page.images) {
                html += `<img src="${img.dataUrl}" alt="Image ${++imageIndex}" />\n`;
            }

            if (i < this.pages.length - 1) {
                html += `<div class="page-break"></div>\n`;
            }
        }

        html += `</body></html>`;
        return html;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    generateMOBI(progressCallback) {
        progressCallback('生成 HTML 内容...', 55);
        const html = this.generateHTML();
        const htmlBytes = new TextEncoder().encode(html);

        progressCallback('压缩内容...', 60);
        const compressed = this.palmDocCompress(htmlBytes);

        progressCallback('构建 MOBI 结构...', 70);
        const mobi = this.buildMOBIFile(compressed, htmlBytes.length);

        progressCallback('完成!', 100);
        return new Blob([mobi], { type: 'application/x-mobipocket-ebook' });
    }

    palmDocCompress(data) {
        const output = [];
        let i = 0;

        while (i < data.length) {
            if (i <= data.length - 3) {
                let bestLen = 0;
                let bestDist = 0;

                for (let dist = 1; dist <= Math.min(2047, i); dist++) {
                    let len = 0;
                    while (len < 10 && i + len < data.length &&
                           data[i + len] === data[i - dist + (len % dist)]) {
                        len++;
                    }
                    if (len >= 3 && len > bestLen) {
                        bestLen = len;
                        bestDist = dist;
                    }
                }

                if (bestLen >= 3) {
                    const code = 0x8000 | ((bestDist << 3) & 0x3FF8) | ((bestLen - 3) & 0x07);
                    output.push((code >> 8) & 0xFF);
                    output.push(code & 0xFF);
                    i += bestLen;
                    continue;
                }
            }

            const byte = data[i];
            if (byte === 0x00 || (byte >= 0x09 && byte <= 0x7F)) {
                output.push(byte);
            } else if (byte >= 0x01 && byte <= 0x08) {
                output.push(0x01);
                output.push(byte);
            } else {
                output.push(byte);
            }
            i++;
        }

        return new Uint8Array(output);
    }

    buildMOBIFile(compressedContent, uncompressedLength) {
        const RECORD_SIZE = 4096;
        const records = [];

        for (let i = 0; i < compressedContent.length; i += RECORD_SIZE) {
            records.push(compressedContent.slice(i, i + RECORD_SIZE));
        }

        if (records.length === 0) {
            records.push(new Uint8Array([0x20]));
        }

        const title = this.metadata.title.substring(0, 32);
        const titleBytes = new TextEncoder().encode(title);
        const paddedTitle = new Uint8Array(32);
        paddedTitle.set(titleBytes.slice(0, 32));

        const numRecords = records.length + 1;
        const pdbHeaderSize = 78;
        const recordListSize = numRecords * 8;
        const headerSize = pdbHeaderSize + recordListSize + 2;

        const mobiHeaderSize = 232;
        const exthHeader = this.buildEXTHHeader();
        const record0Size = 16 + mobiHeaderSize + exthHeader.length;

        const recordOffsets = [headerSize];
        let currentOffset = headerSize + record0Size;
        for (const record of records) {
            recordOffsets.push(currentOffset);
            currentOffset += record.length;
        }

        const totalSize = currentOffset;
        const output = new Uint8Array(totalSize);
        const view = new DataView(output.buffer);

        output.set(paddedTitle, 0);
        view.setUint16(32, 0);
        view.setUint16(34, 0);
        view.setUint32(36, Math.floor(Date.now() / 1000) - 2082844800);
        view.setUint32(40, Math.floor(Date.now() / 1000) - 2082844800);
        view.setUint32(44, 0);
        view.setUint32(48, 0);
        view.setUint32(52, 0);
        view.setUint32(56, 0);
        view.setUint32(60, 0);
        output.set(new TextEncoder().encode('BOOK'), 60);
        output.set(new TextEncoder().encode('MOBI'), 64);
        view.setUint32(68, 0);
        view.setUint32(72, 0);
        view.setUint16(76, numRecords);

        for (let i = 0; i < numRecords; i++) {
            const offset = pdbHeaderSize + i * 8;
            view.setUint32(offset, recordOffsets[i]);
            output[offset + 4] = 0;
            output[offset + 5] = 0;
            output[offset + 6] = 0;
            output[offset + 7] = i & 0xFF;
        }

        let pos = headerSize;

        view.setUint16(pos, 2);
        pos += 2;
        view.setUint16(pos, 0);
        pos += 2;
        view.setUint32(pos, uncompressedLength);
        pos += 4;
        view.setUint16(pos, records.length);
        pos += 2;
        view.setUint16(pos, RECORD_SIZE);
        pos += 2;
        view.setUint32(pos, 0);
        pos += 4;

        output.set(new TextEncoder().encode('MOBI'), pos);
        pos += 4;
        view.setUint32(pos, mobiHeaderSize);
        pos += 4;
        view.setUint32(pos, 2);
        pos += 4;
        view.setUint32(pos, 65001);
        pos += 4;
        view.setUint32(pos, 0);
        pos += 4;
        view.setUint32(pos, 0xFFFFFFFF);
        pos += 4;
        view.setUint32(pos, 0xFFFFFFFF);
        pos += 4;
        view.setUint32(pos, 0xFFFFFFFF);
        pos += 4;
        view.setUint32(pos, 0xFFFFFFFF);
        pos += 4;
        view.setUint32(pos, 0xFFFFFFFF);
        pos += 4;
        view.setUint32(pos, 0xFFFFFFFF);
        pos += 4;
        view.setUint32(pos, 0xFFFFFFFF);
        pos += 4;
        view.setUint32(pos, 0);
        pos += 4;
        view.setUint32(pos, records.length);
        pos += 4;
        view.setUint32(pos, 0);
        pos += 4;
        view.setUint32(pos, 0);
        pos += 4;

        const fullTitle = new TextEncoder().encode(this.metadata.title);
        view.setUint32(pos, 16 + mobiHeaderSize + exthHeader.length);
        pos += 4;
        view.setUint32(pos, fullTitle.length);
        pos += 4;

        view.setUint32(pos, 1033);
        pos += 4;
        view.setUint32(pos, 1033);
        pos += 4;
        view.setUint32(pos, 6);
        pos += 4;
        view.setUint32(pos, 0);
        pos += 4;

        view.setUint32(pos, 0x50);
        pos += 4;

        for (let i = 0; i < 40; i++) {
            view.setUint32(pos, 0);
            pos += 4;
        }

        output.set(exthHeader, pos);
        pos += exthHeader.length;

        output.set(fullTitle, pos);
        pos += fullTitle.length;

        const record0End = headerSize + record0Size;
        while (pos < record0End) {
            output[pos++] = 0;
        }

        for (const record of records) {
            output.set(record, pos);
            pos += record.length;
        }

        return output;
    }

    buildEXTHHeader() {
        const records = [];

        const titleBytes = new TextEncoder().encode(this.metadata.title);
        records.push({ type: 503, data: titleBytes });

        const authorBytes = new TextEncoder().encode(this.metadata.author);
        records.push({ type: 100, data: authorBytes });

        let totalSize = 12;
        for (const record of records) {
            totalSize += 8 + record.data.length;
            totalSize = Math.ceil(totalSize / 4) * 4;
        }

        const exth = new Uint8Array(totalSize);
        const view = new DataView(exth.buffer);

        exth.set(new TextEncoder().encode('EXTH'), 0);
        view.setUint32(4, totalSize);
        view.setUint32(8, records.length);

        let pos = 12;
        for (const record of records) {
            view.setUint32(pos, record.type);
            view.setUint32(pos + 4, 8 + record.data.length);
            exth.set(record.data, pos + 8);
            pos += 8 + record.data.length;
            while (pos % 4 !== 0) {
                exth[pos++] = 0;
            }
        }

        return exth;
    }

    async convert(arrayBuffer, title, author, progressCallback) {
        this.setMetadata(title, author);

        await this.parsePDF(arrayBuffer, progressCallback);

        const mobiBlob = this.generateMOBI(progressCallback);

        return mobiBlob;
    }
}

window.PDFToMOBIConverter = PDFToMOBIConverter;
