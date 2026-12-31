import { createElement } from 'react';
import { z } from 'zod';
import { fromError } from 'zod-validation-error';

export function createMDXComponent<Props extends object>(
  Component: React.FC<Props>,
  schema: z.ZodType<Props, z.ZodTypeDef, unknown>
) {
  const MDXComponent: React.FC<Props> = props => {
    const componentName =
      Component.displayName || Component.name || 'Unknown Component Name';
    validateProps(schema, props, componentName);

    return createElement(Component, props);
  };

  return Object.assign(MDXComponent, { validated: true as const });
}

function validateProps<T extends z.ZodType>(
  schema: T,
  props: z.infer<T>,
  componentName: string
) {
  if (process.env.VERCEL_ENV !== 'production') {
    try {
      schema.parse(props);
    } catch (error) {
      throw new Error(`[${componentName} Error]: ${fromError(error)}`);
    }
  }
}
