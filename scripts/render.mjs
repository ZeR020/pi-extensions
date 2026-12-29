const categories = [
  ['Providers & access', ['pi-keygate', 'pi-river']],
  ['Code search', ['pi-repos', 'pi-zvec-grep']],
  ['Productivity', ['pi-skill-policy']],
  ['Usage & billing', ['pi-fireworks-quota']],
];

// Encode Markdown punctuation as text so upstream data cannot create cells or links.
function plain(value) {
  return value.replace(/\s+/g, ' ').replace(/[&<>|`\\*_[\]~!]/g, c => `&#${c.charCodeAt(0)};`);
}

function row({ name, description, version, stars, install }) {
  const url = `https://github.com/ZeR020/${name}`;
  const command = install ? `\`${install}\`` : `[Install instructions](${url}#readme)`;
  const summary = description ? `${plain(description)}<br>` : '';
  return `| [${name}](${url}) | ${summary}${command} | ${plain(version || '—')} | ${stars} |`;
}

export function render(entries) {
  const groups = new Map([...categories.map(([title]) => [title, []]), ['Other', []]]);
  for (const entry of entries.toSorted((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const category = categories.find(([, names]) => names.includes(entry.name));
    groups.get(category?.[0] ?? 'Other').push(entry);
  }
  const sections = [...groups].filter(([, items]) => items.length);
  const links = sections.map(([title]) => `[${title}](#${title.toLowerCase().replaceAll('&', '').replaceAll(' ', '-')})`);
  const count = entries.length === 1 ? '1 extension' : `${entries.length} extensions`;
  const lines = [
    '# Pi Extensions', '',
    `**${count}** for the [Pi coding agent](https://pi.dev) by [ZeR020](https://github.com/ZeR020).`, '',
    'Run the command for the extension you want, or open its repository for setup and examples.', '',
    links.join(' · '), '',
  ];
  for (const [title, items] of sections) {
    lines.push(`## ${title}`, '', '| Extension | Description & installation | Version | Stars |',
      '| :--- | :--- | :--- | ---: |', ...items.map(row), '');
  }
  lines.push('---', '',
    'Versions come from the default branch of each repository and may differ from npm releases.', '',
    'This catalog refreshes daily from public, non-archived repositories by ZeR020 tagged `pi-extension`. Forks are excluded.', '');
  return lines.join('\n');
}
