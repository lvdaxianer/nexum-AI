import { Select } from "@kobalte/core/select"
import { TextField } from "@kobalte/core/text-field"

export type ModelSelectOption = {
  readonly value: string
  readonly label: string
}

type ModelSelectProps = {
  readonly ariaLabel: string
  readonly value: string
  readonly options: readonly ModelSelectOption[]
  readonly onChange: (value: string) => void
}

type ModelTextFieldProps = {
  readonly id: string
  readonly ariaLabel: string
  readonly value: string
  readonly placeholder: string
  readonly onChange: (value: string) => void
  readonly type?: string
  readonly readOnly?: boolean
  readonly invalid?: boolean
  readonly error?: string
}

/**
 * 模型配置面板的 Kobalte Select 封装，统一选择器的可访问名称和选项渲染。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
export function ModelSelect(props: ModelSelectProps) {
  const selected = () => props.options.find((option) => option.value === props.value)
  return (
    <Select<ModelSelectOption>
      options={[...props.options]}
      value={selected()}
      onChange={(option) => {
        if (option) props.onChange(option.value)
      }}
      optionValue="value"
      optionTextValue="label"
      itemComponent={(itemProps) => (
        <Select.Item item={itemProps.item}>
          <Select.ItemLabel>{itemProps.item.rawValue.label}</Select.ItemLabel>
          <Select.ItemIndicator>✓</Select.ItemIndicator>
        </Select.Item>
      )}
    >
      <Select.Trigger class="model-form-select" aria-label={props.ariaLabel}>
        <Select.Value<ModelSelectOption>>{(state) => state.selectedOption()?.label}</Select.Value>
        <Select.Icon>⌄</Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content class="model-form-select-content">
          <Select.Listbox />
        </Select.Content>
      </Select.Portal>
    </Select>
  )
}

/**
 * 模型配置面板的 Kobalte TextField 封装，保留现有错误和只读状态。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
export function ModelTextField(props: ModelTextFieldProps) {
  return (
    <TextField
      class="model-form-text-field"
      value={props.value}
      onChange={props.onChange}
      validationState={props.invalid ? "invalid" : "valid"}
      readOnly={props.readOnly}
    >
      <TextField.Input
        id={props.id}
        aria-label={props.ariaLabel}
        type={props.type}
        placeholder={props.placeholder}
        aria-invalid={props.invalid}
      />
      {props.error ? <TextField.ErrorMessage class="field-error">{props.error}</TextField.ErrorMessage> : null}
    </TextField>
  )
}
