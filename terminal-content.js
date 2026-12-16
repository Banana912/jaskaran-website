/*
 * Content for the resume terminal (terminal.js).
 *
 * This is the single source of truth: both the interactive terminal and the
 * plain-text fallback view are rendered from this object, so edit it here.
 *
 *   - A directory is a plain object:      { 'name.txt': ..., subdir: {...} }
 *   - A text file is a string.
 *   - A link file is { link: 'https://...', label: '...', text: '...' } —
 *     `open` sends the visitor to `link`, `cat` prints `text` (or the link
 *     itself), and the plain view shows `label` as a normal link.
 *
 * Key order is display order (ls, tree and the plain view keep it).
 */
window.RESUME_TERMINAL = {
  user: 'jaska',
  host: 'itsjaskaran',

  // Printed by `whoami`.
  whoami: 'jaska — Jaskaran Singh, Computer Science student at RMIT (Melbourne), heading toward offensive security.',

  home: {
    about: {
      'whoami.txt':
        'Jaskaran (Jaska) Singh — Computer Science student at RMIT, Melbourne. First-year GPA 4.0 (High Distinction in every course), Westpac Young Technologist Scholarship. Heading toward offensive security; right now doing level-1 IT support, a Windows Server / Active Directory home lab, and the Cisco CCNA.',
      'summary.txt':
        'Customer-focused and self-directed. Two years of client-facing work as a private tutor — diagnosing where someone\'s understanding breaks down and explaining the fix clearly. I taught myself Linux by daily-driving Arch, and I learn best by building things from scratch and breaking them on purpose.',
    },

    skills: {
      'service-desk.txt':
        'First-point-of-contact support. Triaging and prioritising issues by impact and urgency. Clear written and verbal communication. Patient, professional phone manner. Documenting fixes.',
      'microsoft.txt':
        'Microsoft 365 / Office (Outlook, Word, Excel, Teams). Windows 11. Windows Server (home lab). Learning Active Directory, Group Policy, DHCP and DNS.',
      'networking.txt':
        'TCP/IP. IPv4 subnetting and VLSM. VLANs and 802.1Q trunking. DHCP relay. Routing fundamentals. Firewall rules. Studying for the Cisco CCNA (200-301).',
      'linux.txt':
        'Arch and Debian. Command line, Bash, SSH. VirtualBox. OPNsense. Git and GitHub.',
      'programming.txt':
        'C++, Java. HTML, CSS, JavaScript. WordPress.',
    },

    projects: {
      'home-lab.md': [
        'Segmented School Network Home Lab (in progress)',
        'Stack: VirtualBox, OPNsense, Debian, Windows Server, Windows 11',
        '- Designed a VLAN-segmented network for a simulated school (IT, Staff, Students) with VLSM subnetting sized for device counts including BYOD.',
        '- Deployed and networked Windows 11, Windows Server, OPNsense and Debian VMs.',
        '- Configured OPNsense as router and firewall (router-on-a-stick) for policy between VLANs.',
        '- Built a Debian VM as a managed switch (802.1Q VLAN-filtering bridge with access and trunk ports), because VirtualBox has no VLAN-aware switching.',
        '- Next: Active Directory, DNS, DHCP (relay across VLANs) and Group Policy on Windows Server.',
      ].join('\n'),
    },

    experience: {
      'tutor.txt': [
        'Private Tutor (self-employed), Melbourne — 2025–present.',
        'Tutor Year 5 to VCE students one-on-one in maths and English. Diagnose where understanding breaks down and adjust step by step. Run the business independently: scheduling, communication, long-term client relationships.',
      ].join('\n'),
      'web-developer.txt': [
        'Web Developer / UX Designer (volunteer), Rahma Health — May 2026–present.',
        'Build and maintain the WordPress site (Kadence): hosting, content, domain redirects across two domains. Ran a user-centred design process: research, personas, wireframes.',
      ].join('\n'),
      'dhol.txt': [
        'Professional Dhol Performer, Melbourne — 2024–present.',
        'Perform at public and private events. Reliable, punctual, comfortable with the public.',
      ].join('\n'),
    },

    education: {
      'rmit.txt': [
        'Bachelor of Computer Science (Professional), RMIT University — 2026–2029 (expected).',
        'GPA 4.0/4.0 in first year, High Distinction in every course. Westpac Young Technologist Scholarship. Coursework: algorithms and data structures, C++, discrete maths, computer systems (LC-3 assembly).',
      ].join('\n'),
    },

    certs: {
      'certifications.txt': [
        'CompTIA IT Fundamentals (ITF+), 2025.',
        'Cisco CCNA (200-301): in progress, exam planned for early 2027.',
      ].join('\n'),
    },

    contact: {
      'contact.txt': [
        'Email: jasky6610@gmail.com',
        'Phone: 0404 115 046',
        'Site: itsjaskaran.com',
        'GitHub: github.com/Banana912',
        'LinkedIn: linkedin.com/in/jaskaran-singh-013088393',
      ].join('\n'),

      // TODO(Jaskaran): set this to your hosted resume PDF, e.g. '/resume.pdf'
      // or a Google Drive link. While it's empty, `open resume.pdf` says so.
      'resume.pdf': {
        link: '',
        label: 'Resume (PDF)',
        text: 'resume.pdf: PDF document — run `open resume.pdf` to view it.',
      },
      'github.url': { link: 'https://github.com/Banana912', label: 'GitHub' },
      'linkedin.url': { link: 'https://www.linkedin.com/in/jaskaran-singh-013088393/', label: 'LinkedIn' },
    },
  },
};
