import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const previews = [
  ['video01', 'Um instante Aflora'],
  ['video02', 'Um passeio Aflora'],
  ['video03', 'Um olhar Aflora'],
  ['video04', 'Um presente Aflora'],
];

function setMeta(html, attribute, name, content) {
  const pattern = new RegExp(`(<meta\\s+${attribute}="${name}"\\s+content=")[^"]*("\\s*/>)`);
  if (!pattern.test(html)) throw new Error(`Metadado ausente: ${name}`);
  return html.replace(pattern, `$1${content}$2`);
}

export function videoPreviewsPlugin() {
  let outputDir;
  return {
    name: 'video-previews',
    apply: 'build',
    configResolved(config) {
      outputDir = config.build.outDir;
    },
    async closeBundle() {
      const template = await readFile(join(outputDir, 'index.html'), 'utf8');
      for (const [path, title] of previews) {
        const url = `https://aflorapreservada.com.br/${path}`;
        const image = `https://aflorapreservada.com.br/assets/images/video-previews/${path}.jpg`;
        let html = template.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`);
        html = html.replace(/(<link\s+rel="canonical"\s+href=")[^"]*("\s*\/>)\s*/, `$1${url}$2\n`);
        for (const [name, content] of Object.entries({
          'og:type': 'video.other', 'og:url': url, 'og:title': title,
          'og:description': 'Um vídeo para você.', 'og:image': image,
          'og:image:secure_url': image, 'og:image:width': '675',
          'og:image:height': '1200', 'og:image:alt': title,
        })) html = setMeta(html, 'property', name, content);
        for (const [name, content] of Object.entries({
          description: 'Um vídeo para você.', 'twitter:title': title,
          'twitter:description': 'Um vídeo para você.', 'twitter:image': image,
          'twitter:image:alt': title,
        })) html = setMeta(html, 'name', name, content);
        await writeFile(join(outputDir, `${path}-preview.html`), html);
      }
    },
  };
}
