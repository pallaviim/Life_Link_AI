
export const documentVerificationAgent = {
  id: 'document-verification',

  name: 'Document Intelligence and Verification Agent',

  description:
    'Extracts document text with local OCR and flags missing or inconsistent fields for human review.',

  supportedTasks: [
    'extract-document'
  ],

  inputSchema: {
    documentId: 'string'
  },

  outputSchema: {
    verificationStatus: 'PENDING_REVIEW',
    extractedFields: 'object',
    issues: 'array'
  },

  tools: [
    'readAuthorizedDocument',
    'runOcr',
    'saveExtraction'
  ],

  async execute(input, tools) {
    const doc = await tools.readAuthorizedDocument(
      input.documentId
    );

    const text = await tools.runOcr(doc);

    const fields = {
      hospitalName:
        text.match(
          /(?:hospital|clinic)\s*[:\-]?\s*([^\n]{2,100})/i
        )?.[1]?.trim() || null,

      patientName:
        text.match(
          /patient\s*(?:name)?\s*[:\-]?\s*([^\n]{2,100})/i
        )?.[1]?.trim() || null,

      bloodGroup:
        text.match(
          /(?<![A-Z])(AB|A|B|O)[+-](?![A-Z0-9])/i
        )?.[0]?.toUpperCase() || null,

      unitsRequired:
        Number(
          text.match(
            /(?:units?|bags?)\s*[:x-]?\s*(\d+)/i
          )?.[1]
        ) || null,

      doctorDetails:
        text.match(
          /(?:doctor|dr\.)\s*[:\-]?\s*([^\n]{2,100})/i
        )?.[1]?.trim() || null,

      documentDate:
        text.match(
          /\b(\d{4}-\d{2}-\d{2})\b/
        )?.[1] || null,

      requestReference:
        text.match(
          /(?:request|ref(?:erence)?)\s*(?:id|no)?\s*[:#-]?\s*([A-Z0-9-]{4,})/i
        )?.[1] || null
    };

    const issues = Object.entries(fields)
      .filter(([, value]) => !value)
      .map(([key]) => `Missing or unreadable: ${key}`);

    const req = doc.request || {};

    if (
      fields.bloodGroup &&
      req.bloodGroup &&
      fields.bloodGroup !== req.bloodGroup
    ) {
      issues.push(
        'Blood group differs from submitted request'
      );
    }

    if (
      fields.unitsRequired &&
      req.units &&
      fields.unitsRequired !== Number(req.units)
    ) {
      issues.push(
        'Units differ from submitted request'
      );
    }

    const result = {
      verificationStatus: 'PENDING_REVIEW',

      extractedFields: fields,

      extractionConfidence:
        Object.values(fields).filter(Boolean).length / 7,

      issues
    };

    await tools.saveExtraction(
      input.documentId,
      result
    );

    return result;
  }
};
