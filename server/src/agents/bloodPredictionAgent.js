
export const bloodPredictionAgent = {
  id: 'blood-prediction',

  name: 'Blood Demand Prediction Agent',

  description:
    'Calls an explainable scikit-learn forecasting service; insufficient history produces no fabricated forecast.',

  supportedTasks: [
    'predict-demand'
  ],

  inputSchema: {
    periodDays: 'integer'
  },

  outputSchema: {
    status: 'string',
    predictions: 'array'
  },

  tools: [
    'loadHistoricalDemand',
    'forecastService',
    'savePredictions'
  ],

  async execute(input, tools) {
    const history = await tools.loadHistoricalDemand({ region: input?.region });

    const result = await tools.forecastService({
      history,
      periodDays: input?.periodDays || 30,
      region: input?.region
    });

    if (
      result.status === 'ok' &&
      result.predictions?.length
    ) {
      await tools.savePredictions(
        result.predictions
      );
    }

    return result;
  }
};
