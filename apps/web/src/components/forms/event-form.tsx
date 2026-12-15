'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { useCreateEvent } from '@/hooks/events';
import { useUpdateEvent } from '@/hooks/events/use-update-event';
import { useGetAllUsers } from '@/hooks/user';
import { eventSchema } from '@/schemas/event.schema';
import { EventScope, EventType, IEvent, IUser } from '@repo/types';
import { Check, ChevronsUpDown } from 'lucide-react';
import Link from 'next/link';
import LoadingMessage from '../loading-message';
import { ProfileInfo } from '../profile-info';
import { Button } from '../ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui/card';
import { Command, CommandGroup, CommandItem } from '../ui/command';
import { DatePicker } from '../ui/date-picker';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '../ui/field';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupTextarea,
} from '../ui/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Switch } from '../ui/switch';
import { toast } from 'sonner';

interface EventFormProps {
  event?: IEvent;
}

export default function EventForm({ event }: EventFormProps) {
  /**
   * TANSTACK HOOKS
   */
  const { data: users, isLoading: loadingUsers } = useGetAllUsers();
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();

  const router = useRouter();

  const renderButton = (event: IEvent | undefined) => {
    if (event) {
      return (
        <Button type="submit" disabled={updateEvent.isPending}>
          {updateEvent.isPending ? (
            <LoadingMessage message="Actualizando evento" />
          ) : (
            'Actualizar evento'
          )}
        </Button>
      );
    } else {
      return (
        <Button type="submit" disabled={createEvent.isPending}>
          {createEvent.isPending ? (
            <LoadingMessage message="Creando evento" />
          ) : (
            'Crear evento'
          )}
        </Button>
      );
    }
  };

  const form = useForm({
    resolver: zodResolver(eventSchema),
    mode: 'onChange',
    defaultValues: {
      name: event?.name || '',
      summary: event?.summary || '',
      eventScope: event?.eventScope || EventScope.INTERNO,
      eventType: event?.eventType,
      location:
        event?.location ?? 'Av. Pie de la Cuesta 2501, Nacional, 76148 Santiago de Querétaro, Qro.',
      organization: event?.organization ?? (event ? '' : 'UTEQ'),
      startDate: event?.startDate ? new Date(event.startDate) : undefined,
      endDate: event?.endDate ? new Date(event.endDate) : undefined,
      isPrivate: event?.isPrivate || false,
      acceptsProducts: event?.acceptsProducts || false,
      participants: event?.participants
        ? event.participants.map((p: IUser) => p._id)
        : [],
      attendance: event?.attendance || {
        totalParticipants: 0,
        men: 0,
        women: 0,
      },
    },
  });

  const menCount = useWatch({
    control: form.control,
    name: 'attendance.men',
  });

  const womenCount = useWatch({
    control: form.control,
    name: 'attendance.women',
  });

  useEffect(() => {
    const total = (menCount || 0) + (womenCount || 0);
    form.setValue('attendance.totalParticipants', total);
  }, [menCount, womenCount, form]);

  /**
   * HANDLERS
   */
  const onSubmit = async (data: z.infer<typeof eventSchema>) => {
    try {
      const cleanedData = {
        ...data,
        organization: data.organization === '' ? undefined : data.organization,
        attendance: data.attendance
          ? {
              ...data.attendance,
              totalParticipants:
                (data.attendance.men || 0) + (data.attendance.women || 0),
            }
          : {
              totalParticipants: 0,
              men: 0,
              women: 0,
            },
      };

      if (event) {
        await updateEvent.mutateAsync({
          eventId: event._id,
          eventData: cleanedData,
        });
        router.push(`/admin/eventos/${event._id}`);
      } else {
        await createEvent.mutateAsync(cleanedData);
        router.push('/admin/eventos');
      }
    } catch (err) {
      console.error('Error cleaning data', err);
      toast.error('No se pudo guardar el evento');
    }
  };

  const onError = () => {
    toast.error('Por favor corrige los errores en el formulario');
  };

  return (
    <form
      className="flex flex-col gap-6 w-full max-w-2xl"
      onSubmit={form.handleSubmit(onSubmit, onError)}
    >
      <Card>
        <CardHeader>
          <CardTitle>Datos generales del evento</CardTitle>
        </CardHeader>

        <CardContent>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Nombre*</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      {...field}
                      id={field.name}
                      aria-invalid={fieldState.invalid}
                      placeholder="Ingresa el nombre del evento"
                    />
                  </InputGroup>
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="summary"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Descripción*</FieldLabel>
                  <InputGroup>
                    <InputGroupTextarea
                      {...field}
                      id={field.name}
                      aria-invalid={fieldState.invalid}
                      placeholder="e.g. La Universidad Tecnológica de Querétaro (UTEQ) y el Centro de Ingeniería y Desarrollo Industrial (CIDESI) se enorgullecen en presentar el 4to. Congreso Internacional de Manufactura Inteligente, Mecatrónica y Elementos Tecnológicos de la Industria 4.0. donde..."
                    />
                    <InputGroupAddon align="block-end">
                      {field.value?.length}/500
                    </InputGroupAddon>
                  </InputGroup>
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="eventScope"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Alcance del evento*</FieldLabel>
                  <FieldDescription>Selecciona si el alcance del evento es interno o externo a la universidad</FieldDescription>
                  <Select {...field} onValueChange={field.onChange}>
                    <SelectTrigger
                      id={field.name}
                      onBlur={field.onBlur}
                      aria-invalid={fieldState.invalid}
                    >
                      <SelectValue placeholder="Selecciona el alcance" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.values(EventScope).map((scope) => (
                        <SelectItem key={scope} value={scope}>
                          {scope}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="eventType"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Tipo de evento*</FieldLabel>
                  <Select value={field.value ?? ''} onValueChange={field.onChange}>
                    <SelectTrigger
                      id={field.name}
                      onBlur={field.onBlur}
                      aria-invalid={fieldState.invalid}
                    >
                      <SelectValue placeholder="Selecciona el tipo de evento" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.values(EventType).map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="location"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Ubicación*</FieldLabel>
                  <FieldDescription>Indica la ubicación donde se llevó a cabo el evento.</FieldDescription>
                  <InputGroup>
                    <InputGroupInput
                      {...field}
                      id={field.name}
                      aria-invalid={fieldState.invalid}
                      placeholder="Ingresa la ubicación del evento"
                    />
                  </InputGroup>
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="organization"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Organización*</FieldLabel>
                  <FieldDescription>Indica la organización que se encargó del evento.</FieldDescription>
                  <InputGroup>
                    <InputGroupInput
                      {...field}
                      id={field.name}
                      aria-invalid={fieldState.invalid}
                      placeholder="Ingresa el nombre de la organización"
                    />
                  </InputGroup>
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fechas</CardTitle>
          <CardDescription>
            Define las fechas del evento (la fecha de término no es
            obligatoria).
          </CardDescription>
        </CardHeader>

        <CardContent>
          <FieldGroup>
            <div className="flex gap-6 flex-col md:flex-row">
              <Controller
                control={form.control}
                name="startDate"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={field.name}>
                      Fecha de inicio*
                    </FieldLabel>
                    <DatePicker
                      date={field.value}
                      onChange={(date) => {
                        field.onChange(date);
                        if (form.getValues('endDate')) form.trigger('endDate');
                      }}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="endDate"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={field.name}>
                      Fecha de término
                    </FieldLabel>
                    <DatePicker date={field.value} onChange={field.onChange} />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Comité organizador</CardTitle>
          <CardDescription>Selecciona a los miembros organizadores del evento.</CardDescription>
        </CardHeader>

        <CardContent>
          <Controller
            control={form.control}
            name="participants"
            render={({ field }) => {
              const value = field.value ?? [];

              return (
                <FieldGroup>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        className="w-full justify-between font-normal"
                      >
                        {value.length ? (
                          `${value.length} seleccionados`
                        ) : (
                          <span className="text-muted-foreground font-normal">
                            Sin selección
                          </span>
                        )}
                        <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50" />
                      </Button>
                    </PopoverTrigger>

                    <PopoverContent className="w-[calc(100vw-2rem)] sm:w-full md:w-xl max-h-96 overflow-y-auto p-0">
                      <Command>
                        <CommandGroup>
                          {loadingUsers ? (
                            <CommandItem disabled>
                              <LoadingMessage />
                            </CommandItem>
                          ) : users.length > 0 ? (
                            users.map((user: IUser) => {
                              const selected = value.includes(user._id);

                              return (
                                <CommandItem
                                  key={user._id}
                                  onSelect={() => {
                                    field.onChange(
                                      selected
                                        ? value.filter((v) => v !== user._id)
                                        : [...value, user._id],
                                    );
                                  }}
                                  className="flex justify-between"
                                >
                                  <ProfileInfo
                                    givenName={user.givenName}
                                    familyName={user.familyName}
                                    avatarUrl={user.avatarUrl}
                                    userType={user.type}
                                    size="sm"
                                  />
                                  <Check
                                    className={`mr-2 h-4 w-4 ${
                                      selected ? 'opacity-100' : 'opacity-0'
                                    }`}
                                  />
                                </CommandItem>
                              );
                            })
                          ) : (
                            <div className="w-full select-none p-2 flex items-center justify-center">
                              <span className="text-muted-foreground text-sm">
                                No se encontraron usuarios.
                              </span>
                            </div>
                          )}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </FieldGroup>
              );
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Asistencia al evento</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>

            <Controller
              control={form.control}
              name="attendance.men"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Hombres</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      {...field}
                      id={field.name}
                      type="number"
                      min={0}
                      placeholder="Ej: 50"
                      value={field.value ?? 0}
                      onChange={(e) => {
                        const value = e.target.value;
                        field.onChange(value === '' ? 0 : Number(value));
                      }}
                    />
                  </InputGroup>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="attendance.women"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Mujeres</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      {...field}
                      id={field.name}
                      type="number"
                      min={0}
                      placeholder="Ej: 50"
                      value={field.value ?? 0}
                      onChange={(e) => {
                        const value = e.target.value;
                        field.onChange(value === '' ? 0 : Number(value));
                      }}
                    />
                  </InputGroup>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <div className="p-4 bg-muted rounded-md border border-border">
              <div className="text-sm font-medium text-muted-foreground">
                Total de asistentes
              </div>
              <div className="text-2xl font-bold mt-2">
                {(form.watch('attendance.men') || 0) +
                  (form.watch('attendance.women') || 0)}
              </div>
            </div>

          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ajustes</CardTitle>
        </CardHeader>

        <CardContent>
          <FieldGroup>
            <Controller
              control={form.control}
              name="isPrivate"
              render={({ field: { onChange, ...field }, fieldState }) => (
                <Field
                  orientation={'horizontal'}
                  data-invalid={fieldState.invalid}
                >
                  <FieldContent>
                    <FieldLabel htmlFor={field.name}>Evento Privado</FieldLabel>
                    <FieldDescription>
                      Al marcar esta opción, el evento no será visible a otros usuarios.
                    </FieldDescription>
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </FieldContent>
                  <Switch
                    id={field.name}
                    name={field.name}
                    checked={field.value}
                    onCheckedChange={onChange}
                    aria-invalid={fieldState.invalid}
                  />
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="acceptsProducts"
              render={({ field: { onChange, ...field }, fieldState }) => (
                <Field
                  orientation={'horizontal'}
                  data-invalid={fieldState.invalid}
                >
                  <FieldContent>
                    <FieldLabel htmlFor={field.name}>
                      Acepta Productos
                    </FieldLabel>
                    <FieldDescription>
                      Al activar esta opción, los organizadores podrán seleccionar
                      productos de algún proyecto que hayan sido presentados en el evento.
                    </FieldDescription>
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </FieldContent>
                  <Switch
                    id={field.name}
                    name={field.name}
                    checked={field.value}
                    onCheckedChange={onChange}
                    aria-invalid={fieldState.invalid}
                  />
                </Field>
              )}
            />
          </FieldGroup>
        </CardContent>
      </Card>

      <div className="flex gap-2">
        <Button variant={'outline'} type="button" asChild>
          <Link href="/admin/eventos">Cancelar</Link>
        </Button>
        {renderButton(event)}
      </div>
    </form>
  );
}
