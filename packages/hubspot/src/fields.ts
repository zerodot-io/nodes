// SPDX-License-Identifier: AGPL-3.0-only
// The fields of each object, with the HubSpot property of each field. Made from the field lists of the node.
import {
  BUYING_ROLES,
  EMPLOYMENT_ROLES,
  EMPLOYMENT_SENIORITIES,
  EMPLOYMENT_SUB_ROLES,
  LANGUAGE_CODES,
  QUARANTINE_REASONS,
  TIME_ZONES,
  TRAFFIC_SOURCES,
} from "./options";

export type FieldKind =
  | "string"
  | "number"
  | "numberText"
  | "boolean"
  | "dateMs"
  | "dateRaw"
  | "enum"
  | "multi";

export type FieldSpec = {
  key: string;
  prop: string;
  kind: FieldKind;
  title: string;
  description?: string;
  options?: readonly (readonly [string, string])[];
};

export const CONTACT_FIELDS: readonly FieldSpec[] = [
  { key: "annualRevenue", prop: "annualrevenue", kind: "numberText", title: "Annual Revenue" },
  {
    key: "buyingRole",
    prop: "hs_buying_role",
    kind: "multi",
    title: "Buying Role",
    description:
      "Role the contact plays during the sales process. Contacts can have multiple roles, and can share roles with others.",
    options: BUYING_ROLES,
  },
  { key: "city", prop: "city", kind: "string", title: "City" },
  {
    key: "clickedFacebookAd",
    prop: "hs_facebook_ad_clicked",
    kind: "string",
    title: "Clicked Facebook Ad",
  },
  {
    key: "closeDate",
    prop: "closedate",
    kind: "dateMs",
    title: "Close Date",
    description: "A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  { key: "companyName", prop: "company", kind: "string", title: "Company Name" },
  { key: "companySize", prop: "company_size", kind: "string", title: "Company Size" },
  { key: "contactOwner", prop: "hubspot_owner_id", kind: "string", title: "Contact Owner" },
  { key: "country", prop: "country", kind: "string", title: "Country/Region" },
  {
    key: "countryRegionCode",
    prop: "hs_country_region_code",
    kind: "string",
    title: "Country/Region Code",
    description: "The contact's two-letter country code",
  },
  {
    key: "dateOfBirth",
    prop: "date_of_birth",
    kind: "dateRaw",
    title: "Date of Birth",
    description: "A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  { key: "degree", prop: "degree", kind: "string", title: "Degree" },
  {
    key: "emailCustomerQuarantinedReason",
    prop: "hs_email_customer_quarantined_reason",
    kind: "enum",
    title: "Email Address Quarantine Reason",
    description: "The reason why the email address has been quarantined",
    options: QUARANTINE_REASONS,
  },
  {
    key: "employmentRole",
    prop: "hs_role",
    kind: "enum",
    title: "Employment Role",
    description: "Job role",
    options: EMPLOYMENT_ROLES,
  },
  {
    key: "employmentSeniority",
    prop: "hs_seniority",
    kind: "enum",
    title: "Employment Seniority",
    description: "Job Seniority",
    options: EMPLOYMENT_SENIORITIES,
  },
  {
    key: "employmentSubRole",
    prop: "hs_sub_role",
    kind: "enum",
    title: "Employment Sub Role",
    description: "Job sub role",
    options: EMPLOYMENT_SUB_ROLES,
  },
  {
    key: "enrichedEmailBounceDetected",
    prop: "hs_enriched_email_bounce_detected",
    kind: "boolean",
    title: "Enriched Email Bounce Detected",
  },
  {
    key: "facebookClickId",
    prop: "hs_facebook_click_id",
    kind: "number",
    title: "Facebook Click ID",
  },
  { key: "faxNumber", prop: "fax", kind: "string", title: "Fax Number" },
  {
    key: "fieldOfStudy",
    prop: "field_of_study",
    kind: "string",
    title: "Field Of Study",
    description:
      "A contact's field of study. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool",
  },
  {
    key: "firstName",
    prop: "firstname",
    kind: "string",
    title: "First Name",
    description: "A contact's first name",
  },
  { key: "gender", prop: "gender", kind: "string", title: "Gender" },
  {
    key: "googleAdClickId",
    prop: "hs_google_click_id",
    kind: "number",
    title: "Google Ad Click ID",
  },
  {
    key: "graduationDate",
    prop: "graduation_date",
    kind: "dateRaw",
    title: "Graduation Date",
    description:
      "A contact's graduation date. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool. A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "industry",
    prop: "industry",
    kind: "string",
    title: "Industry",
    description: "The industry a contact is in",
  },
  {
    key: "inferredLanguageCodes",
    prop: "hs_inferred_language_codes",
    kind: "enum",
    title: "Inferred Language Codes",
    description: "Inferred languages based on location. ISO 639-1.",
    options: LANGUAGE_CODES,
  },
  {
    key: "jobFunction",
    prop: "job_function",
    kind: "string",
    title: "Job Function",
    description:
      "A contact's job function. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool",
  },
  {
    key: "jobTitle",
    prop: "jobtitle",
    kind: "string",
    title: "Job Title",
    description: "A contact's job title",
  },
  {
    key: "lastName",
    prop: "lastname",
    kind: "string",
    title: "Last Name",
    description: "A contact's last name",
  },
  {
    key: "latestTrafficSource",
    prop: "hs_latest_source",
    kind: "enum",
    title: "Latest Traffic Source",
    description: "The source of the latest session for a contact",
    options: TRAFFIC_SOURCES,
  },
  {
    key: "latestTrafficSourceDate",
    prop: "hs_latest_source_timestamp",
    kind: "dateMs",
    title: "Latest Traffic Source Date",
    description:
      "The time of the latest session for a contact A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "leadStatus",
    prop: "hs_lead_status",
    kind: "string",
    title: "Lead Status",
    description: "The contact's sales, prospecting or outreach status.",
  },
  {
    key: "processingContactData",
    prop: "hs_legal_basis",
    kind: "string",
    title: "Legal Basic For Processing Contact Data",
    description:
      "Legal basis for processing contact's data; 'Not applicable' will exempt the contact from GDPR protections.",
  },
  {
    key: "lifeCycleStage",
    prop: "lifecyclestage",
    kind: "string",
    title: "Lifecycle Stage",
    description:
      "The qualification of contacts to sales readiness. It can be set through imports, forms, workflows, and manually on a per contact basis.",
  },
  {
    key: "linkedinUrl",
    prop: "hs_linkedin_url",
    kind: "string",
    title: "LinkedIn URL",
    description: "The URL of the contact's LinkedIn page",
  },
  {
    key: "maritalStatus",
    prop: "marital_status",
    kind: "string",
    title: "Marital Status",
    description:
      "A contact's marital status. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool",
  },
  {
    key: "memberEmail",
    prop: "hs_content_membership_email",
    kind: "string",
    title: "Member Email",
    description: "Email used to send private content information to members",
  },
  {
    key: "membershipNote",
    prop: "hs_content_membership_notes",
    kind: "string",
    title: "Membership Note",
    description: "The notes relating to the contact's content membership",
  },
  {
    key: "message",
    prop: "message",
    kind: "string",
    title: "Message",
    description:
      "A default property to be used for any message or comments a contact may want to leave on a form",
  },
  {
    key: "militaryStatus",
    prop: "military_status",
    kind: "string",
    title: "Military Status",
    description:
      "Contact's military status. Required for the Facebook Ads Integration. Automatically synced from the Lead Ads tool.",
  },
  {
    key: "mobilePhoneNumber",
    prop: "mobilephone",
    kind: "string",
    title: "Mobile Phone Number",
    description: "A contact's mobile phone number",
  },
  {
    key: "numberOfEmployees",
    prop: "numemployees",
    kind: "string",
    title: "Number Of Employees",
    description: "The number of company employees.",
  },
  {
    key: "originalSource",
    prop: "hs_analytics_source",
    kind: "string",
    title: "Original Source",
    description:
      "The first known source through which a contact found your website. Source is automatically set by HubSpot, but may be updated manually.",
  },
  {
    key: "persona",
    prop: "hs_persona",
    kind: "string",
    title: "Persona",
    description: "A contact's persona",
  },
  {
    key: "phoneNumber",
    prop: "phone",
    kind: "string",
    title: "Phone Number",
    description: "A contact's primary phone number",
  },
  {
    key: "postalCode",
    prop: "zip",
    kind: "string",
    title: "Postal Code",
    description: "The contact's zip code. This might be set via import, form, or integration.",
  },
  {
    key: "prefferedLanguage",
    prop: "hs_language",
    kind: "string",
    title: "Preffered Language",
    description:
      "Set your contact's preferred language for communications. This property can be changed from an import, form, or integration.",
  },
  {
    key: "prospectingAgentLastEnrolled",
    prop: "hs_prospecting_agent_last_enrolled",
    kind: "dateMs",
    title: "Prospecting Agent Last Enrolled",
    description:
      "The last time the Prospecting Agent enrolled this contact A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "prospectingAgentTotalEnrolledCount",
    prop: "hs_prospecting_agent_total_enrolled_count",
    kind: "number",
    title: "Prospecting Agent Total Enrolled Count",
  },
  {
    key: "relationshipStatus",
    prop: "relationship_status",
    kind: "string",
    title: "Relationship Status",
    description:
      "A contact's relationship status. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool",
  },
  {
    key: "salutation",
    prop: "salutation",
    kind: "string",
    title: "Salutation",
    description: "The title used to address a contact",
  },
  {
    key: "school",
    prop: "school",
    kind: "string",
    title: "School",
    description:
      "A contact's school. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool",
  },
  {
    key: "seniority",
    prop: "seniority",
    kind: "string",
    title: "Seniority",
    description:
      "A contact's seniority. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool",
  },
  {
    key: "startDate",
    prop: "start_date",
    kind: "dateRaw",
    title: "Start Date",
    description:
      "A contact's start date. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool. A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "stateRegion",
    prop: "state",
    kind: "string",
    title: "State/Region",
    description:
      "The contact's state of residence. This might be set via import, form, or integration.",
  },
  {
    key: "stateRegionCode",
    prop: "hs_state_code",
    kind: "string",
    title: "State/Region Code",
    description: "The contact's state or region code",
  },
  {
    key: "status",
    prop: "hs_content_membership_status",
    kind: "string",
    title: "Status",
    description: "The status of the contact's content membership.",
  },
  {
    key: "streetAddress",
    prop: "address",
    kind: "string",
    title: "Street Address",
    description: "A contact's street address, including apartment or unit #",
  },
  {
    key: "timeZone",
    prop: "hs_timezone",
    kind: "enum",
    title: "Time Zone",
    description:
      "The contact\u2019s time zone. This can be set automatically by HubSpot based on other contact properties. It can also be set manually for each contact.",
    options: TIME_ZONES,
  },
  {
    key: "twitterUsername",
    prop: "twitterhandle",
    kind: "string",
    title: "Twitter Username",
    description:
      "The contact's Twitter handle. This is set by HubSpot using the contact's email address.",
  },
  {
    key: "websiteUrl",
    prop: "website",
    kind: "string",
    title: "Website URL",
    description: "The contact's company website",
  },
  {
    key: "whatsappPhoneNumber",
    prop: "hs_whatsapp_phone_number",
    kind: "string",
    title: "WhatsApp Phone Number",
    description: "The phone number associated with the contact\u2019s WhatsApp account",
  },
  {
    key: "workEmail",
    prop: "work_email",
    kind: "string",
    title: "Work Email",
    description:
      "A contact's work email. This property is required for the Facebook Ads Integration. This property will be automatically synced via the Lead Ads tool",
  },
];

export const COMPANY_CREATE_FIELDS: readonly FieldSpec[] = [
  { key: "aboutUs", prop: "about_us", kind: "string", title: "About Us" },
  {
    key: "annualRevenue",
    prop: "annualrevenue",
    kind: "numberText",
    title: "Annual Revenue",
    description: "The actual or estimated annual revenue of the company",
  },
  {
    key: "city",
    prop: "city",
    kind: "string",
    title: "City",
    description: "The city where the company is located",
  },
  {
    key: "closeDate",
    prop: "closedate",
    kind: "dateMs",
    title: "Close Date",
    description:
      "The date the company or organization was closed as a customer. A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "companyDomainName",
    prop: "domain",
    kind: "string",
    title: "Company Domain Name",
    description: "The domain name of the company or organization",
  },
  {
    key: "companyOwner",
    prop: "hubspot_owner_id",
    kind: "string",
    title: "Company Owner",
    description: "The owner of the company.",
  },
  {
    key: "countryRegion",
    prop: "country",
    kind: "string",
    title: "Country/Region",
    description: "The country/region in which the company or organization is located",
  },
  {
    key: "description",
    prop: "description",
    kind: "string",
    title: "Description",
    description: "A short statement about the company's mission and goals",
  },
  {
    key: "facebookFans",
    prop: "facebookfans",
    kind: "number",
    title: "Facebook Fans",
    description: "Number of facebook fans",
  },
  {
    key: "googlePlusPage",
    prop: "googleplus_page",
    kind: "string",
    title: "Google Plus Page",
    description: "The URL of the Google Plus page for the company or organization",
  },
  {
    key: "industry",
    prop: "industry",
    kind: "string",
    title: "Industry",
    description: "The type of business the company performs.",
  },
  {
    key: "isPublic",
    prop: "is_public",
    kind: "boolean",
    title: "Is Public",
    description: "Whether that the company is publicly traded",
  },
  {
    key: "leadStatus",
    prop: "hs_lead_status",
    kind: "string",
    title: "Lead Status",
    description: "The company's sales, prospecting or outreach status.",
  },
  {
    key: "lifecycleStatus",
    prop: "lifecyclestage",
    kind: "string",
    title: "Lifecycle Stage",
    description:
      "The most advanced lifecycle stage across all contacts associated with this company or organization.",
  },
  {
    key: "linkedinBio",
    prop: "linkedinbio",
    kind: "string",
    title: "LinkedIn Bio",
    description: "The LinkedIn bio for the company or organization",
  },
  {
    key: "linkedInCompanyPage",
    prop: "linkedin_company_page",
    kind: "string",
    title: "LinkedIn Company Page",
    description: "The URL of the LinkedIn company page for the company or organization",
  },
  {
    key: "numberOfEmployees",
    prop: "numberofemployees",
    kind: "number",
    title: "Number Of Employees",
    description: "The total number of employees who work for the company or organization",
  },
  {
    key: "originalSourceType",
    prop: "hs_analytics_source",
    kind: "string",
    title: "Original Source Type",
    description:
      "Original source for the contact with the earliest activity for this company or organization.",
  },
  {
    key: "phoneNumber",
    prop: "phone",
    kind: "string",
    title: "Phone Number",
    description: "A company's primary phone number. Powered by HubSpot Insights.",
  },
  {
    key: "postalCode",
    prop: "zip",
    kind: "string",
    title: "Postal Code",
    description:
      "The postal or zip code of the company or organization. Powered by HubSpot Insights.",
  },
  {
    key: "stateRegion",
    prop: "state",
    kind: "string",
    title: "State/Region",
    description:
      "The state or region in which the company or organization is located. Powered by HubSpot Insights.",
  },
  {
    key: "streetAddress",
    prop: "address",
    kind: "string",
    title: "Street Address",
    description:
      "The street address of the company or organization, including unit number. Powered by HubSpot Insights.",
  },
  {
    key: "streetAddress2",
    prop: "address2",
    kind: "string",
    title: "Street Address 2",
    description:
      "The additional address of the company or organization. Powered by HubSpot Insights.",
  },
  {
    key: "targetAccount",
    prop: "hs_target_account",
    kind: "string",
    title: "Target Account",
    description:
      "The Target Account property is a means to flag high priority companies if you are following an account based strategy.",
  },
  {
    key: "timezone",
    prop: "timezone",
    kind: "string",
    title: "Timezone",
    description:
      "The time zone where the company or organization is located. Powered by HubSpot Insights.",
  },
  {
    key: "totalMoneyRaised",
    prop: "total_money_raised",
    kind: "number",
    title: "Total Money Raised",
    description: "The total amount of money raised by the company. Powered by HubSpot Insights.",
  },
  {
    key: "twitterBio",
    prop: "twitterbio",
    kind: "string",
    title: "Twitter Bio",
    description: "The Twitter bio of the company or organization",
  },
  {
    key: "twitterFollowers",
    prop: "twitterfollowers",
    kind: "number",
    title: "Twitter Followers",
    description: "The number of Twitter followers of the company or organization",
  },
  {
    key: "twitterHandle",
    prop: "twitterhandle",
    kind: "string",
    title: "Twitter Handle",
    description: "The main twitter account of the company or organization",
  },
  {
    key: "type",
    prop: "type",
    kind: "string",
    title: "Type",
    description: "The optional classification of this company record - prospect, partner, etc.",
  },
  {
    key: "webTechnologies",
    prop: "web_technologies",
    kind: "string",
    title: "Web Technologies",
    description:
      "The web technologies used by the company or organization. Powered by HubSpot Insights.",
  },
  {
    key: "websiteUrl",
    prop: "website",
    kind: "string",
    title: "Website URL",
    description:
      "The main website of the company or organization. This property is used to identify unique companies. Powered by HubSpot Insights.",
  },
  {
    key: "yearFounded",
    prop: "founded_year",
    kind: "string",
    title: "Year Founded",
    description: "The year the company was created. Powered by HubSpot Insights.",
  },
];

export const COMPANY_UPDATE_FIELDS: readonly FieldSpec[] = [
  { key: "aboutUs", prop: "about_us", kind: "string", title: "About Us" },
  {
    key: "annualRevenue",
    prop: "annualrevenue",
    kind: "numberText",
    title: "Annual Revenue",
    description: "The actual or estimated annual revenue of the company",
  },
  {
    key: "city",
    prop: "city",
    kind: "string",
    title: "City",
    description: "The city where the company is located",
  },
  {
    key: "closeDate",
    prop: "closedate",
    kind: "dateMs",
    title: "Close Date",
    description:
      "The date the company or organization was closed as a customer. A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "companyDomainName",
    prop: "domain",
    kind: "string",
    title: "Company Domain Name",
    description: "The domain name of the company or organization",
  },
  {
    key: "companyOwner",
    prop: "hubspot_owner_id",
    kind: "string",
    title: "Company Owner",
    description: "The owner of the company.",
  },
  {
    key: "countryRegion",
    prop: "country",
    kind: "string",
    title: "Country/Region",
    description: "The country/region in which the company or organization is located",
  },
  {
    key: "description",
    prop: "description",
    kind: "string",
    title: "Description",
    description: "A short statement about the company's mission and goals",
  },
  {
    key: "facebookFans",
    prop: "facebookfans",
    kind: "number",
    title: "Facebook Fans",
    description: "Number of facebook fans",
  },
  {
    key: "googlePlusPage",
    prop: "googleplus_page",
    kind: "string",
    title: "Google Plus Page",
    description: "The URL of the Google Plus page for the company or organization",
  },
  {
    key: "industry",
    prop: "industry",
    kind: "string",
    title: "Industry",
    description: "The type of business the company performs.",
  },
  {
    key: "isPublic",
    prop: "is_public",
    kind: "boolean",
    title: "Is Public",
    description: "Whether that the company is publicly traded",
  },
  {
    key: "leadStatus",
    prop: "hs_lead_status",
    kind: "string",
    title: "Lead Status",
    description: "The company's sales, prospecting or outreach status.",
  },
  {
    key: "lifecycleStatus",
    prop: "lifecyclestage",
    kind: "string",
    title: "Lifecycle Stage",
    description:
      "The most advanced lifecycle stage across all contacts associated with this company or organization.",
  },
  {
    key: "linkedinBio",
    prop: "linkedinbio",
    kind: "string",
    title: "Linkedin Bio",
    description: "The LinkedIn bio for the company or organization",
  },
  {
    key: "linkedInCompanyPage",
    prop: "linkedin_company_page",
    kind: "string",
    title: "LinkedIn Company Page",
    description: "The URL of the LinkedIn company page for the company or organization",
  },
  { key: "name", prop: "name", kind: "string", title: "Name" },
  {
    key: "numberOfEmployees",
    prop: "numberofemployees",
    kind: "number",
    title: "Number Of Employees",
    description: "The total number of employees who work for the company or organization",
  },
  {
    key: "originalSourceType",
    prop: "hs_analytics_source",
    kind: "string",
    title: "Original Source Type",
    description:
      "Original source for the contact with the earliest activity for this company or organization.",
  },
  {
    key: "phoneNumber",
    prop: "phone",
    kind: "string",
    title: "Phone Number",
    description: "A company's primary phone number. Powered by HubSpot Insights.",
  },
  {
    key: "postalCode",
    prop: "zip",
    kind: "string",
    title: "Postal Code",
    description:
      "The postal or zip code of the company or organization. Powered by HubSpot Insights.",
  },
  {
    key: "stateRegion",
    prop: "state",
    kind: "string",
    title: "State/Region",
    description:
      "The state or region in which the company or organization is located. Powered by HubSpot Insights.",
  },
  {
    key: "streetAddress",
    prop: "address",
    kind: "string",
    title: "Street Address",
    description:
      "The street address of the company or organization, including unit number. Powered by HubSpot Insights.",
  },
  {
    key: "streetAddress2",
    prop: "address2",
    kind: "string",
    title: "Street Address 2",
    description:
      "The additional address of the company or organization. Powered by HubSpot Insights.",
  },
  {
    key: "targetAccount",
    prop: "hs_target_account",
    kind: "string",
    title: "Target Account",
    description:
      "The Target Account property is a means to flag high priority companies if you are following an account based strategy.",
  },
  {
    key: "timezone",
    prop: "timezone",
    kind: "string",
    title: "Timezone",
    description:
      "The time zone where the company or organization is located. Powered by HubSpot Insights.",
  },
  {
    key: "totalMoneyRaised",
    prop: "total_money_raised",
    kind: "number",
    title: "Total Money Raised",
    description: "The total amount of money raised by the company. Powered by HubSpot Insights.",
  },
  {
    key: "twitterBio",
    prop: "twitterbio",
    kind: "string",
    title: "Twitter Bio",
    description: "The Twitter bio of the company or organization",
  },
  {
    key: "twitterFollowers",
    prop: "twitterfollowers",
    kind: "number",
    title: "Twitter Followers",
    description: "The number of Twitter followers of the company or organization",
  },
  {
    key: "twitterHandle",
    prop: "twitterhandle",
    kind: "string",
    title: "Twitter Handle",
    description: "The main twitter account of the company or organization",
  },
  {
    key: "type",
    prop: "type",
    kind: "string",
    title: "Type",
    description: "The optional classification of this company record - prospect, partner, etc.",
  },
  {
    key: "webTechnologies",
    prop: "web_technologies",
    kind: "string",
    title: "Web Technologies",
    description:
      "The web technologies used by the company or organization. Powered by HubSpot Insights.",
  },
  {
    key: "websiteUrl",
    prop: "website",
    kind: "string",
    title: "Website URL",
    description:
      "The main website of the company or organization. This property is used to identify unique companies. Powered by HubSpot Insights.",
  },
  {
    key: "yearFounded",
    prop: "founded_year",
    kind: "string",
    title: "Year Founded",
    description: "The year the company was created. Powered by HubSpot Insights.",
  },
];

export const DEAL_CREATE_FIELDS: readonly FieldSpec[] = [
  { key: "amount", prop: "amount", kind: "string", title: "Amount" },
  {
    key: "closeDate",
    prop: "closedate",
    kind: "dateMs",
    title: "Close Date",
    description: "A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  { key: "description", prop: "description", kind: "string", title: "Deal Description" },
  { key: "dealName", prop: "dealname", kind: "string", title: "Deal Name" },
  {
    key: "dealOwner",
    prop: "hubspot_owner_id",
    kind: "string",
    title: "Deal Owner",
    description: "The HubSpot user to be assigned to the deal",
  },
  { key: "dealType", prop: "dealtype", kind: "string", title: "Deal Type" },
  { key: "pipeline", prop: "pipeline", kind: "string", title: "Pipeline" },
];

export const DEAL_UPDATE_FIELDS: readonly FieldSpec[] = [
  { key: "amount", prop: "amount", kind: "string", title: "Amount" },
  {
    key: "closeDate",
    prop: "closedate",
    kind: "dateMs",
    title: "Close Date",
    description: "A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  { key: "description", prop: "description", kind: "string", title: "Deal Description" },
  { key: "dealName", prop: "dealname", kind: "string", title: "Deal Name" },
  {
    key: "dealOwner",
    prop: "hubspot_owner_id",
    kind: "string",
    title: "Deal Owner",
    description: "The HubSpot user to be assigned to the deal",
  },
  {
    key: "stage",
    prop: "dealstage",
    kind: "string",
    title: "Deal Stage",
    description:
      "The deal stage is required when creating a deal. See the CRM Pipelines API for details on managing pipelines and stages.",
  },
  { key: "dealType", prop: "dealtype", kind: "string", title: "Deal Type" },
  { key: "pipeline", prop: "pipeline", kind: "string", title: "Pipeline" },
];

export const TICKET_CREATE_FIELDS: readonly FieldSpec[] = [
  {
    key: "category",
    prop: "hs_ticket_category",
    kind: "string",
    title: "Category",
    description: "Main reason customer reached out for help.",
  },
  {
    key: "closeDate",
    prop: "closed_date",
    kind: "dateMs",
    title: "Close Date",
    description:
      "The date the ticket was closed. A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "createDate",
    prop: "createdate",
    kind: "dateMs",
    title: "Create Date",
    description:
      "The date the ticket was created. A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "description",
    prop: "content",
    kind: "string",
    title: "Description",
    description: "Description of the ticket",
  },
  {
    key: "priority",
    prop: "hs_ticket_priority",
    kind: "string",
    title: "Priority",
    description: "The level of attention needed on the ticket.",
  },
  {
    key: "resolution",
    prop: "hs_resolution",
    kind: "string",
    title: "Resolution",
    description: "The action taken to resolve the ticket.",
  },
  {
    key: "source",
    prop: "source_type",
    kind: "string",
    title: "Source",
    description: "Channel where ticket was originally submitted.",
  },
  {
    key: "ticketOwnerId",
    prop: "hubspot_owner_id",
    kind: "string",
    title: "Ticket Owner",
    description:
      "The user from your team that the ticket is assigned to. You can assign additional users to a ticket record by creating a custom HubSpot user property.",
  },
];

export const TICKET_UPDATE_FIELDS: readonly FieldSpec[] = [
  {
    key: "category",
    prop: "hs_ticket_category",
    kind: "string",
    title: "Category",
    description: "Main reason customer reached out for help.",
  },
  {
    key: "closeDate",
    prop: "closed_date",
    kind: "dateMs",
    title: "Close Date",
    description:
      "The date the ticket was closed. A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "createDate",
    prop: "createdate",
    kind: "dateMs",
    title: "Create Date",
    description:
      "The date the ticket was created. A date and time as ISO 8601, such as 2025-01-31T10:00:00Z",
  },
  {
    key: "description",
    prop: "content",
    kind: "string",
    title: "Description",
    description: "Description of the ticket",
  },
  {
    key: "pipelineId",
    prop: "hs_pipeline",
    kind: "string",
    title: "Pipeline",
    description: "The ID of the pipeline the ticket is in.",
  },
  {
    key: "priority",
    prop: "hs_ticket_priority",
    kind: "string",
    title: "Priority",
    description: "The level of attention needed on the ticket.",
  },
  {
    key: "resolution",
    prop: "hs_resolution",
    kind: "string",
    title: "Resolution",
    description: "The action taken to resolve the ticket.",
  },
  {
    key: "source",
    prop: "source_type",
    kind: "string",
    title: "Source",
    description: "Channel where ticket was originally submitted.",
  },
  {
    key: "stageId",
    prop: "hs_pipeline_stage",
    kind: "string",
    title: "Stage",
    description: "The stage ID of the pipeline the ticket is in; depends on Pipeline ID.",
  },
  { key: "ticketName", prop: "subject", kind: "string", title: "Ticket Name" },
  {
    key: "ticketOwnerId",
    prop: "hubspot_owner_id",
    kind: "string",
    title: "Ticket Owner",
    description:
      "The user from your team that the ticket is assigned to. You can assign additional users to a ticket record by creating a custom HubSpot user property.",
  },
];
