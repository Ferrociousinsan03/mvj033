# EXAMGUARD – Secure Examination Paper Management & Leak Intelligence System

## 1. Basic Idea of the Project

EXAMGUARD is a centralized, secure examination paper management system designed to prevent question paper leaks, ensure secure paper distribution, verify paper authenticity, and investigate suspected leaks.

It manages the complete examination paper lifecycle, starting from question creation and paper generation to multi-authority approval, scheduled release, secure distribution to examination centres, offline verification, and leak investigation.

**Tagline: Secure. Distribute. Verify. Investigate.**

## 2. Main Features

### 1. User Authentication and Role-Based Access
- Secure login and logout.
- Different user roles with specific permissions.
- Roles: Super Administrator, Institution Administrator, Question Setter, Trustee, Examination Centre, and Investigator.
- Users can only access features and information permitted for their roles.

### 2. Central Question Bank
- Add, edit, delete, and manage questions.
- Organize questions by subject, topic, difficulty, and question type.
- Record question setters and their contributions.
- Prevent duplicate questions.
- Maintain question history and versions.

### 3. Automatic Question Paper Generation
- Generate examination papers automatically from the question bank.
- Support configurable topics, difficulty levels, marks, and question types.
- Default configuration: 10 topics with 9 questions from each topic, producing a 90-question paper.
- Ensure questions meet the examination requirements.
- Generate downloadable examination paper PDFs.

### 4. Multi-Authority Paper Approval
- Five authorized trustees review an examination paper.
- At least three out of five trustees must approve the same paper version before release.
- Record each trustee's approval or rejection.
- Prevent unauthorized paper release.
- Require fresh approvals whenever an approved paper is modified.

### 5. Scheduled Examination Paper Release
- Allow administrators to schedule paper release dates and times.
- Prevent access before the authorized release time.
- Automatically make approved papers available at the scheduled time.
- Maintain release records.

### 6. Secure Examination Paper Distribution
- Assign specific examination papers to specific examination centres.
- Encrypt examination papers before distribution.
- Allow only authorized centres to access their assigned papers.
- Track downloads and access activities.
- Prevent unauthorized access to papers assigned to other centres.

### 7. Offline Examination Paper Authorization
- Allow examination centres to download authorized examination packages before an examination.
- Generate digitally signed authorization tokens.
- Bind authorization to the specific examination, paper, centre, version, and validity period.
- Verify authorization without an internet connection using a trusted public key.
- Allow offline verification of previously downloaded papers.
- Synchronize verification records when internet connectivity returns.

### 8. Paper Integrity and Authenticity Verification
- Generate SHA-256 hashes for examination papers.
- Verify whether a downloaded paper has been modified.
- Use digital signatures to verify authorization authenticity.
- Detect unauthorized modifications or invalid versions.
- Display clear verification results.

### 9. AI-Based Examination Leak Investigation
- Allow investigators to upload suspected leaked question papers.
- Extract text from uploaded PDFs and images using OCR.
- Compare suspected leaked questions against the original question bank and generated examination papers.
- Identify exact, partial, and similar question matches.
- Identify potential source papers and relevant question-setter records.
- Generate an investigation report containing matching questions and supporting evidence.
- Present findings as investigative leads, not automatic proof of who leaked the paper.

### 10. Audit Logs and Activity Monitoring
- Record important user activities.
- Track question creation, paper generation, approvals, downloads, verification, and investigations.
- Record timestamps and responsible users.
- Allow authorized administrators to review activity history.

### 11. Notifications and Alerts
- Notify trustees about pending paper approvals.
- Notify administrators about approval completion.
- Notify examination centres about paper availability.
- Alert relevant users about failed verification and suspicious activities.
- Notify investigators about investigation updates.

### 12. Role-Based Dashboards
- Provide separate dashboards for each user role.
- Display relevant examinations, approvals, questions, distribution status, verification results, and investigations.
- Show useful statistics and activity summaries.

## 3. Overall Workflow

1. Administrators create an examination.
2. Question setters add questions to the central question bank.
3. The system generates an examination paper according to configured requirements.
4. Five trustees review the paper, and at least three must approve it.
5. The administrator schedules its release.
6. The system encrypts and distributes the paper to assigned examination centres.
7. Centres download their authorized examination packages.
8. Centres verify paper authenticity and authorization, even when offline.
9. Verification records synchronize when connectivity returns.
10. If a leak is suspected, investigators upload the leaked paper.
11. The AI investigation module compares questions and generates an evidence-based investigation report.

**Core Objective:** Build a secure, reliable, and centralized examination paper management system that protects examination papers throughout their lifecycle, supports offline examination centres, and helps investigators identify potential sources of paper leaks.
