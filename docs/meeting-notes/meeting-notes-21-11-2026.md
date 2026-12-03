# Meeting Notes -- Client Demo and Feedback on Frontend and Backend Design

**Date:** 21 November 2026
**Project:** AWS Customer Support Email Campaign
**Meeting Type:** Client review and feedback
**Topics:** Frontend demo, backend system design, logging, and advanced feature suggestions

## 1. Meeting purpose

Meeting with the client to demonstrate the current frontend
implementation and backend draft design, gather feedback, and discuss
possible improvements and advanced features for the project.

## 2. Frontend demo and feedback

- Demonstrated the local frontend implementation to the client.
- Received feedback and suggestions on the frontend structure.
- Suggested separating the email subject and body into distinct fields in the frontend.
- Suggested supporting segment creation using filters.

## 3. Backend design demo and feedback

- Presented the draft backend system diagram to the client.
- Received feedback and suggestions on the backend system design.
- The client also suggested considering some alternative tools and services for parts of the system.
- Discussed questions about logging and received suggestions from the client to help address the concerns.

## 4. Advanced feature and technical suggestions

The client proposed or suggested several possible enhancements:

- **AI agent:** Consider adding an AI agent as an advanced feature.
- **Amazon SES templates:** Use Amazon SES built-in templates instead of maintaining a separate template table.
- **Cognito and CloudWatch:** Use a Cognito trigger (hook) connected to CloudWatch for monitoring or logging.
- **MCP agent:** Create an MCP-connected agent that users can interact with to perform tasks automatically.
- **Filter-based segments:** Allow users to create audience segments by applying filters.

## 5. Key takeaways

- The frontend and backend drafts were demonstrated to the client and received feedback for further refinement.
- The team should review the client's suggestions and assess which improvements and advanced features are suitable for the project scope.
