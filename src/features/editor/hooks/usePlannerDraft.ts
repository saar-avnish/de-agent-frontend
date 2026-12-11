import { useState, useCallback, useMemo } from 'react';
import { PlannerContract } from '../../../types';
import { errorMessage } from '../../../utils/errors';

export const EMPTY_BLUEPRINT: PlannerContract = {
  project_name: 'de_agent_project',
  warehouse: 'duckdb',
  domain: 'core',
  sources: [],
  models: [],
};

export const DEFAULT_MEDALLION_BLUEPRINT: PlannerContract = {
  project_name: 'medallion_retail_dw',
  warehouse: 'duckdb',
  domain: 'retail',
  sources: [
    {
      name: 'raw_pos',
      schema_name: 'raw_pos',
      description: 'Point-of-sale operational transaction feed',
      tables: [
        {
          name: 'orders',
          description: 'Inbound POS order header records',
          columns: [
            {
              name: 'order_id',
              data_type: 'integer',
              column_role: 'primary_key',
              data_tests: ['unique', 'not_null'],
            },
            {
              name: 'customer_id',
              data_type: 'integer',
              column_role: 'foreign_key',
              data_tests: ['not_null'],
            },
            { name: 'order_ts', data_type: 'timestamp', column_role: 'audit_timestamp' },
            { name: 'gross_amount', data_type: 'numeric', column_role: 'measure' },
          ],
        },
      ],
    },
  ],
  models: [
    {
      name: 'brz_pos_orders',
      layer: 'bronze',
      sub_layer: 'raw_ingestion',
      kimball_type: 'source_mirror',
      domain: 'retail',
      estimated_row_count: 50000,
      is_time_series: false,
      grain: ['order_id'],
      dependencies: ['raw_pos.orders'],
      columns: [
        {
          name: 'order_id',
          data_type: 'integer',
          column_role: 'primary_key',
          data_tests: ['unique', 'not_null'],
        },
        {
          name: 'customer_id',
          data_type: 'integer',
          column_role: 'foreign_key',
          data_tests: ['not_null'],
        },
        { name: 'order_ts', data_type: 'timestamp', column_role: 'audit_timestamp' },
        { name: 'gross_amount', data_type: 'numeric', column_role: 'measure' },
      ],
      tdd_fixtures: [],
    },
    {
      name: 'stg_pos_orders',
      layer: 'silver',
      sub_layer: 'cleansed_staging',
      kimball_type: 'staging',
      domain: 'retail',
      estimated_row_count: 50000,
      is_time_series: false,
      grain: ['order_id'],
      dependencies: ["ref('brz_pos_orders')"],
      columns: [
        {
          name: 'order_id',
          data_type: 'integer',
          column_role: 'primary_key',
          data_tests: ['unique', 'not_null'],
        },
        {
          name: 'customer_id',
          data_type: 'integer',
          column_role: 'foreign_key',
          data_tests: ['not_null'],
        },
        { name: 'order_date', data_type: 'date', column_role: 'audit_timestamp' },
        { name: 'net_amount', data_type: 'numeric', column_role: 'measure' },
      ],
      tdd_fixtures: [
        {
          test_name: 'test_stg_pos_orders_normalization',
          description: 'Verify positive order cleansing and amount mapping',
          given: [
            {
              input: "ref('brz_pos_orders')",
              rows: [
                {
                  order_id: 101,
                  customer_id: 7,
                  order_ts: '2026-01-01 10:00:00',
                  gross_amount: 120.0,
                },
              ],
            },
          ],
          expect: {
            rows: [{ order_id: 101, customer_id: 7, net_amount: 120.0 }],
          },
        },
      ],
    },
    {
      name: 'dim_customers',
      layer: 'gold',
      sub_layer: 'conformed_dimension',
      kimball_type: 'dimension',
      scd_type: 'type_2',
      domain: 'retail',
      estimated_row_count: 25000,
      is_time_series: false,
      grain: ['customer_id'],
      dependencies: ["ref('stg_pos_orders')"],
      columns: [
        {
          name: 'customer_id',
          data_type: 'integer',
          column_role: 'primary_key',
          data_tests: ['unique', 'not_null'],
        },
        { name: 'valid_from', data_type: 'timestamp', column_role: 'audit_timestamp' },
        { name: 'valid_to', data_type: 'timestamp', column_role: 'audit_timestamp' },
        { name: 'is_current', data_type: 'boolean', column_role: 'attribute' },
      ],
      tdd_fixtures: [],
    },
    {
      name: 'fct_retail_orders',
      layer: 'gold',
      sub_layer: 'transactional_fact',
      kimball_type: 'fact',
      domain: 'retail',
      estimated_row_count: 1500000,
      is_time_series: true,
      grain: ['order_id'],
      dependencies: ["ref('stg_pos_orders')", "ref('dim_customers')"],
      columns: [
        {
          name: 'order_id',
          data_type: 'integer',
          column_role: 'primary_key',
          data_tests: ['unique', 'not_null'],
        },
        {
          name: 'customer_id',
          data_type: 'integer',
          column_role: 'foreign_key',
          data_tests: ['not_null'],
        },
        { name: 'order_date', data_type: 'date', column_role: 'audit_timestamp' },
        { name: 'net_amount', data_type: 'numeric', column_role: 'measure' },
      ],
      tdd_fixtures: [],
    },
    {
      name: 'agg_daily_retail_sales',
      layer: 'platinum',
      sub_layer: 'executive_summary',
      kimball_type: 'aggregate',
      domain: 'retail',
      estimated_row_count: 120000,
      is_time_series: false,
      grain: ['order_date'],
      dependencies: ["ref('fct_retail_orders')"],
      columns: [
        {
          name: 'order_date',
          data_type: 'date',
          column_role: 'primary_key',
          data_tests: ['unique', 'not_null'],
        },
        { name: 'total_orders', data_type: 'integer', column_role: 'measure' },
        { name: 'total_revenue', data_type: 'numeric', column_role: 'measure' },
      ],
      tdd_fixtures: [],
    },
  ],
};

const INITIAL_BLUEPRINT_TEXT = JSON.stringify(DEFAULT_MEDALLION_BLUEPRINT, null, 2);

export function usePlannerDraft() {
  const [plannerText, setPlannerText] = useState<string>(INITIAL_BLUEPRINT_TEXT);
  const [savedBaseline, setSavedBaseline] = useState<string>(INITIAL_BLUEPRINT_TEXT);

  const { parsedPlanner, jsonError } = useMemo(() => {
    try {
      const parsed = JSON.parse(plannerText) as PlannerContract;
      return { parsedPlanner: parsed, jsonError: null as string | null };
    } catch (err) {
      return {
        parsedPlanner: null as PlannerContract | null,
        jsonError: errorMessage(err, 'Invalid JSON syntax'),
      };
    }
  }, [plannerText]);

  const isDirty = plannerText !== savedBaseline;

  const updatePlannerText = useCallback((nextText: string) => {
    setPlannerText(nextText);
  }, []);

  const formatPlannerJson = useCallback(() => {
    try {
      const parsed = JSON.parse(plannerText);
      const formatted = JSON.stringify(parsed, null, 2);
      setPlannerText(formatted);
    } catch {
      // Ignore format when JSON syntax is invalid
    }
  }, [plannerText]);

  const applyUploadedText = useCallback((content: string) => {
    try {
      const parsed = JSON.parse(content);
      const pretty = JSON.stringify(parsed, null, 2);
      setPlannerText(pretty);
      setSavedBaseline(pretty);
    } catch {
      setPlannerText(content);
    }
  }, []);

  const resetPlannerDraft = useCallback(
    (warehouse = 'duckdb', projectName = 'de_agent_project') => {
      const fresh: PlannerContract = {
        ...EMPTY_BLUEPRINT,
        project_name: projectName || EMPTY_BLUEPRINT.project_name,
        warehouse: warehouse || EMPTY_BLUEPRINT.warehouse,
      };
      const nextText = JSON.stringify(fresh, null, 2);
      setPlannerText(nextText);
      setSavedBaseline(nextText);
    },
    []
  );

  const syncRuntimeMetadata = useCallback((projectName: string, warehouse: string) => {
    setPlannerText((prev) => {
      try {
        const parsed = JSON.parse(prev);
        const updated = {
          ...parsed,
          project_name: projectName || parsed.project_name,
          warehouse: warehouse || parsed.warehouse,
        };
        const formatted = JSON.stringify(updated, null, 2);
        return formatted;
      } catch {
        return prev;
      }
    });
  }, []);

  const markClean = useCallback(() => {
    setSavedBaseline(plannerText);
  }, [plannerText]);

  return {
    plannerText,
    parsedPlanner,
    jsonError,
    isDirty,
    updatePlannerText,
    formatPlannerJson,
    applyUploadedText,
    resetPlannerDraft,
    syncRuntimeMetadata,
    markClean,
  };
}
