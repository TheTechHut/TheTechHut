#!/usr/bin/env node
/*
 * Which field each role is filed under (catFromTitle in assets/js/jobs-feeds.js), on titles taken
 * from the live board. "For you" and the job emails show roles by field, so a finance analyst
 * under Data & AI is the first thing a visitor would see. No network.
 *
 *   node scripts/tests/job_fields.test.js
 */
'use strict';
var assert = require('assert');
var F = require('../../assets/js/jobs-feeds.js'), M = require('../../assets/js/match.js');

var WANT = {
  'Data & AI': ['Data Scientist', 'Data Scientist, Stanbic IBTC Pension Managers Limited', 'Marketing Data Analyst', 'Senior Analytics Engineer', 'BI/DATA Developer',
    'Analyste Base de données[ouvert aux candidats internes & externes]', 'Machine Learning Engineer L3', 'Talent Pool - Senior Data Scientist', 'Data Science Intern',
    'Data Analytics Lead, Group Internal Audit', 'AI Engineer', 'Senior Database Administrator (MySQL, PostgreSQL) - Takealot', '206840 - Data Architect-Snr', 'Information Management Officer (Nationals Only)'],
  'Software Engineering': ['Senior Backend Engineer III (.NET)', 'Senior Software Engineer, Security Platform', 'Senior PHP Developer, AI-assisted (part-time contract)', 'Full Stack Engineer (Node.js & React)',
    'Forward Deployed Engineer, Professional Services - App Services & Dev', 'DS - Développeur Fullstack Java Angular Confirmé', 'Engineering Manager - Data Platform', 'Senior Mobile iOS Engineer',
    'GRADUATE TRAINEE – SOFTWARE DEVELOPMENT', '2027 Software Dev Engineer Intern - ZAF', 'Software Engineering', 'Senior IOS Engineer "Swift UI"', 'Solutions Architect'],
  'DevOps & Infrastructure': ['DevOps Engineer', 'Senior Site Reliability Engineer', 'Senior Platform Engineer', 'GRADUATE TRAINEE – NETWORK ENGINEERING', 'Senior System Administrator', 'Data Center Engineering Operations - 2027 Internship'],
  'Cybersecurity': ['Lead Security Engineer', 'Cyber Security Analyst', 'MR D - Senior Application Security (AppSec) Engineer', 'Senior DevSecOps Engineer', 'IT Security Specialist', 'Analyste Sécurité L2', 'Group Data Protection Officer', 'Senior GRC Analyst', 'Manager - Cybersecurity Audit & Pentest'],
  'Design': ['UI/UX Designer', 'Senior Product Designer', 'Graphic Designer', 'Motion Designer'],
  'Product & Operations': ['Product Owner', 'Senior Product Manager - Machine Learning', 'Head of Product: SME Banking', 'SVP of Product', 'Senior Scrum Master', 'Business Analyst', 'IT Business Analyst', 'Product Management Intern'],
  'QA & Testing': ['QA Engineer', 'Software Testing Engineer', 'Senior Quality Assurance Engineer, Finergi', 'Technical Test Analyst-1'],
  'Technical Support': ['IT Support Technician', 'Technical Support Engineer', 'ICT Assistant', 'Assistant IT officer', 'INFORMATION TECHNOLOGY ASSISTANT', 'Student Attachment - ICT', 'Information and Communication Technology Associate'],
  'Other fields': ['Account Analyst', 'Rwanda Financial Analyst', 'Treasury Operations Analyst', 'Manager, Transformation Project Management – HR Data Quality', 'Accounts Payable Analyst', 'Senior Logistics Analyst Nigeria', 'Analyst Relations Director', 'Credit Policy Analyst', 'AML Analyst',
    'Regional Vice President, Startups – AI & Digital Natives (East)', 'CIVIL ENGINEER', 'Junior Mechanical Engineer', 'Learning and Development Intern', 'Senior Business Developer', 'Area Trade Developer, Across Kenya',
    'Head of Product Marketing', 'Production Supervisor', 'Critical Infrastructure Electrical Engineer, Field Engineering', 'Regional Security Officer (South West)', 'Senior Customer Engineer, Majors', 'Furniture Designer/Draftsman',
    'Manager, Banking Legal Services (Project, Asset Finance and Export Development)', 'Graduate Trainee – Quality Assurance & Food Safety', 'Chargé de paie ( logiciel Sage)', 'Commodity Buyer ICT', '2026 Young Graduate Program'],
};
var wrong = [], n = 0;
Object.keys(WANT).forEach(function (c) {
  WANT[c].forEach(function (t) { n++; var got = F.catFromTitle(t); if (got !== c) wrong.push(t + ': ' + got + ', not ' + c); });
});
assert.deepStrictEqual(wrong, []);
assert.deepStrictEqual(Object.keys(WANT).filter(function (c) { return M.CATS.indexOf(c) < 0; }), [F.OTHER], 'every field but OTHER is one people can pick');

// A source's own field names give way to ours, unless the title names none.
assert.deepStrictEqual(F.catsOf('206840 - Data Architect-Snr', ['Data Science & Analytics']), ['Data & AI']);
assert.deepStrictEqual(F.catsOf('Conceptual Copywriter', ['Content & Editorial']), ['Content & Editorial']);
assert.deepStrictEqual(F.catsOf('Account Analyst', null), [F.OTHER]);

// So a finance analyst is no longer a match for someone who picked Data & AI.
var pick = { cats: ['Data & AI'], regions: ['Rest of Africa'], country: 'KE' };
var jobs = ['Account Analyst', 'Data Scientist'].map(function (t, i) { return { id: i, title: t, cats: F.catsOf(t), location: 'Kigali, Rwanda', region: 'Rest of Africa', date: '2026-12-24' }; });
assert.deepStrictEqual(M.jobs(pick, jobs).map(function (x) { return x.job.title; }), ['Data Scientist']);
console.log('job fields: ' + n + ' titles filed as they should be');
