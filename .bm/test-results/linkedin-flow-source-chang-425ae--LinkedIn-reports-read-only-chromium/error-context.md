# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: linkedin-flow.spec.ts >> source-changed server conflicts immediately make LinkedIn reports read-only
- Location: tests\e2e\linkedin-flow.spec.ts:954:5

# Error details

```
Test timeout of 180000ms exceeded.
```

```
Error: locator.click: Test timeout of 180000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: 'Continue', exact: true })
    - locator resolved to <button disabled type="submit" class="inline-flex shrink-0 items-center justify-center rounded-lg border font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out max-sm:min-h-11 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-45 motion-reduce:transform-none motion-reduce:tra…>…</button>
  - attempting click action
    2 × waiting for element to be visible, enabled and stable
      - element is not enabled
    - retrying click action
    - waiting 20ms
    2 × waiting for element to be visible, enabled and stable
      - element is not enabled
    - retrying click action
      - waiting 100ms
    337 × waiting for element to be visible, enabled and stable
        - element is not enabled
      - retrying click action
        - waiting 500ms

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - link "Skip to content" [ref=e2] [cursor=pointer]:
    - /url: "#main-content"
  - generic [ref=e3]:
    - complementary [ref=e4]:
      - generic [ref=e5]:
        - link "Talent Launch home" [ref=e7] [cursor=pointer]:
          - /url: /dashboard
          - text: Talent Launch
        - link "Talent Launch home":
          - /url: /dashboard
      - navigation "Primary navigation" [ref=e8]:
        - region [ref=e9]:
          - heading "Workspace" [level=2] [ref=e10]
          - generic [ref=e11]:
            - link "Overview" [ref=e13] [cursor=pointer]:
              - /url: /dashboard
            - link "Career" [ref=e21] [cursor=pointer]:
              - /url: /dashboard/career
        - region [ref=e28]:
          - heading "Career profile" [level=2] [ref=e29]
          - generic [ref=e30]:
            - link "Builder" [ref=e32] [cursor=pointer]:
              - /url: /dashboard/builder
            - link "Resume Checker" [ref=e39] [cursor=pointer]:
              - /url: /dashboard/checker
            - link "LinkedIn" [ref=e45] [cursor=pointer]:
              - /url: /dashboard/linkedin
            - link "GitHub" [ref=e52] [cursor=pointer]:
              - /url: /dashboard/github
            - link "Portfolio" [ref=e59] [cursor=pointer]:
              - /url: /dashboard/portfolio
        - region [ref=e66]:
          - heading "Opportunities" [level=2] [ref=e67]
          - generic [ref=e68]:
            - link "Applications" [ref=e70] [cursor=pointer]:
              - /url: /dashboard/applications
            - link "Interview Coach" [ref=e77] [cursor=pointer]:
              - /url: /dashboard/interviews
        - region [ref=e81]:
          - heading "Account" [level=2] [ref=e82]
          - generic [ref=e83]:
            - link "Billing" [ref=e85] [cursor=pointer]:
              - /url: /dashboard/billing
            - link "Settings" [ref=e90] [cursor=pointer]:
              - /url: /dashboard/settings
        - region [ref=e95]:
          - heading "Administration" [level=2] [ref=e96]
          - link "Admin" [ref=e99] [cursor=pointer]:
            - /url: /dashboard/admin
      - button "Collapse sidebar" [ref=e105]
    - generic [ref=e109]:
      - banner [ref=e110]:
        - generic [ref=e111]:
          - generic [ref=e112]:
            - button "Open navigation menu" [ref=e113]
            - button [ref=e115]
            - dialog [ref=e116]:
              - generic [ref=e117]:
                - link [ref=e118] [cursor=pointer]:
                  - /url: /dashboard
                  - text: Talent Launch
                - button [ref=e119]
              - button [ref=e123]: Search workspace
              - navigation [ref=e127]:
                - region [ref=e128]:
                  - heading [level=2] [ref=e129]: Workspace
                  - generic [ref=e130]:
                    - link [ref=e132] [cursor=pointer]:
                      - /url: /dashboard
                      - text: Overview
                    - link [ref=e140] [cursor=pointer]:
                      - /url: /dashboard/career
                      - text: Career
                - region [ref=e147]:
                  - heading [level=2] [ref=e148]: Career profile
                  - generic [ref=e149]:
                    - link [ref=e151] [cursor=pointer]:
                      - /url: /dashboard/builder
                      - text: Builder
                    - link [ref=e158] [cursor=pointer]:
                      - /url: /dashboard/checker
                      - text: Resume Checker
                    - link [ref=e164] [cursor=pointer]:
                      - /url: /dashboard/linkedin
                      - text: LinkedIn
                    - link [ref=e171] [cursor=pointer]:
                      - /url: /dashboard/github
                      - text: GitHub
                    - link [ref=e178] [cursor=pointer]:
                      - /url: /dashboard/portfolio
                      - text: Portfolio
                - region [ref=e185]:
                  - heading [level=2] [ref=e186]: Opportunities
                  - generic [ref=e187]:
                    - link [ref=e189] [cursor=pointer]:
                      - /url: /dashboard/applications
                      - text: Applications
                    - link [ref=e196] [cursor=pointer]:
                      - /url: /dashboard/interviews
                      - text: Interview Coach
                - region [ref=e200]:
                  - heading [level=2] [ref=e201]: Account
                  - generic [ref=e202]:
                    - link [ref=e204] [cursor=pointer]:
                      - /url: /dashboard/billing
                      - text: Billing
                    - link [ref=e209] [cursor=pointer]:
                      - /url: /dashboard/settings
                      - text: Settings
                - region [ref=e214]:
                  - heading [level=2] [ref=e215]: Administration
                  - link [ref=e218] [cursor=pointer]:
                    - /url: /dashboard/admin
                    - text: Admin
          - link "Talent Launch home" [ref=e224] [cursor=pointer]:
            - /url: /dashboard
            - text: Talent Launch
          - generic [ref=e225]:
            - text: Personal workspace
            - generic "Breadcrumb" [ref=e226]: Career profile/LinkedIn
        - generic [ref=e227]:
          - button "Search Talent Launch" [ref=e228]: Search workspaceCtrl K
          - button "Search Talent Launch" [ref=e232]
          - button "Quick create" [ref=e236]
          - button "Open AI workspace, status available when opened" [ref=e238]
          - button "Notifications" [ref=e242]
          - link "Help and career guidance" [ref=e246] [cursor=pointer]:
            - /url: /dashboard/guidance
          - text: resume_linkedin
          - button "Sign out" [ref=e251]: YT
      - main [ref=e252]:
        - generic [ref=e254]:
          - generic [ref=e255]:
            - generic [ref=e256]:
              - generic [ref=e257]: Profile review
              - heading "Improve your LinkedIn profile" [level=1] [ref=e258]
              - paragraph [ref=e259]: Start with your LinkedIn link. TalentLaunch will guide you to clear, ready-to-copy improvements without changing your profile automatically.
            - link "My career goal" [ref=e261] [cursor=pointer]:
              - /url: /dashboard/career
          - region [ref=e266]:
            - complementary [ref=e267]:
              - paragraph [ref=e268]: About 2 minutes
              - heading "Set up your profile review" [level=2] [ref=e269]
              - paragraph [ref=e270]: Answer three simple questions. We will then show you the easiest way to check your current profile.
              - list "LinkedIn coach questions" [ref=e271]:
                - listitem [ref=e272]:
                  - button "Profile linkCurrent question" [ref=e273]
                - listitem [ref=e279]:
                  - button "Job goalUp next" [disabled] [ref=e280]
                - listitem [ref=e287]:
                  - button "SkillsUp next" [disabled] [ref=e288]
              - paragraph [ref=e294]: Your link tells us which profile belongs to you. LinkedIn does not include the profile text with the link.
            - generic [ref=e295]:
              - generic [ref=e296]:
                - generic [ref=e297]:
                  - paragraph [ref=e298]: Guided setup
                  - paragraph [ref=e299]: Question 1 of 3
                - progressbar "LinkedIn coach setup progress"
              - generic [ref=e300]:
                - generic [ref=e306]:
                  - paragraph [ref=e307]: TalentLaunch Coach
                  - generic [ref=e308]:
                    - paragraph [ref=e309]: Let's make the suggestions useful for you.
                    - paragraph [ref=e310]: Add your profile link, the kind of job you want, and the skills you want recruiters to notice.
                - status [ref=e311]:
                  - generic [ref=e316]:
                    - paragraph [ref=e317]: TalentLaunch Coach
                    - generic [ref=e318]:
                      - paragraph [ref=e319]: Paste your LinkedIn profile link
                      - paragraph [ref=e320]: It usually looks like linkedin.com/in/your-name. We use it to keep your review attached to the right profile.
              - generic [ref=e321]:
                - generic [ref=e322]:
                  - text: LinkedIn profile link
                  - textbox "LinkedIn profile link" [active] [ref=e323]:
                    - /placeholder: linkedin.com/in/your-name
                    - text: linkedin.com/in/avery-morgan-example
                  - paragraph [ref=e324]: We save the link now. We will ask for profile content only when it is needed.
                - generic [ref=e325]:
                  - button "Continue" [disabled] [ref=e326]
                  - paragraph [ref=e329]: You can change these answers later.
    - button "Open AI workspace" [ref=e330]
```